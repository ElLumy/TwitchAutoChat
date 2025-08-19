// Content Script para Twitch Auto Chat
// Interactúa directamente con el DOM de Twitch

class TwitchAutoChatContent {
  constructor() {
    this.isInitialized = false;
    this.observers = [];
    this.retryCount = 0;
    this.maxRetries = 5;
    this.playerErrorCount = 0;
    this.maxPlayerErrors = 3;
    this.isTyping = false;
    this.isSending = false;
    this.enableHeavyObservers = false; // Monitoreo ligero por rendimiento
    this.lastVideoTime = null;
    this.lastVideoCheckTs = null;
    
    // Selectores optimizados para elementos de Twitch (sin duplicados innecesarios)
    this.selectors = {
      chatInput: [
        // Selectores principales más específicos y ordenados por prioridad
        'div[data-a-target="chat-input"] div[contenteditable="true"][role="textbox"]',
        'div[data-slate-editor="true"][contenteditable="true"][role="textbox"]',
        '[data-a-target="chat-input"] [contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]'
      ],
      // Botón de envío como respaldo
      chatSendButton: [
        'button[data-a-target="chat-send-button"]',
        'button[aria-label*="Send"]'
      ],
      chatContainer: [
        '.chat-shell',
        '.chat-room',
        '[data-a-target="chat-scroller"]'
      ],
      chatRulesButton: [
        // CAMBIO: ampliar variantes del botón de aceptar reglas/consentimiento
        'button[data-a-target="chat-rules-ok-button"]',
        '.chat-rules button[data-test-selector="accept-button"]',
        'button[data-a-target="community-guidelines-warning-accept"]', // CAMBIO
        'button[data-a-target="consent-prompt-accept"]', // CAMBIO
        'button[data-a-target="identity-cta-accept-button"]' // CAMBIO
      ],
      playPauseButton: [
        'button[data-a-target="player-play-pause-button"]',
        '.player-controls button[aria-label*="Play"]',
        '.player-controls button[aria-label*="Pause"]'
      ],
      playerContainer: [
        '.video-player',
        '[data-a-target="player-overlay-click-handler"]',
        '.player-overlay-background'
      ],
      errorOverlay: [
        '.player-overlay-background',
        '.content-overlay-gate__content',
        '[data-a-target="player-overlay-content-gate"]'
      ]
    };
    
    this.init();
  }

  async init() {
    console.log('🚀 Twitch Auto Chat Content Script iniciado');
    
    // Verificar si estamos en una página de canal live
    if (!this.isLivePage()) {
      console.log('⚠️ No es una página de canal en vivo');
      return;
    }
    
    // Configurar listeners
    this.setupMessageListener();
    
    // Esperar a que la página esté completamente cargada
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.initializeContent());
    } else {
      this.initializeContent();
    }
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true; // Mantener canal abierto
    });
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.action) {
        case 'sendComment':
          const result = await this.sendChatMessage();
          sendResponse({ success: result.success, error: result.error });
          break;
          
        case 'reinitialize':
          console.log('🔄 Reinicializando content script');
          this.cleanup();
          setTimeout(() => this.initializeContent(), 2000);
          sendResponse({ success: true });
          break;
          
        default:
          sendResponse({ error: 'Acción desconocida' });
      }
    } catch (error) {
      console.error('Error manejando mensaje:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async initializeContent() {
    if (this.isInitialized) {
      console.log('⚠️ Ya inicializado, saltando...');
      return;
    }

    console.log('⚙️ Inicializando contenido...');
    
    // Esperar a que los elementos críticos estén disponibles
    await this.waitForElements();
    
    // Asegurar que el chat esté expandido/preparado
    this.ensureChatReady();
    
    // Configurar observadores
    this.setupMutationObservers();
    
    // Verificar y aceptar reglas del chat si aparecen
    this.handleChatRules();
    
    // Iniciar monitoreo del reproductor
    this.startPlayerMonitoring();
    
    this.isInitialized = true;
    console.log('✅ Content script inicializado correctamente');
  }

  async waitForElements() {
    const maxWaitTime = 30000; // 30 segundos
    const startTime = Date.now();
    
    console.log(`🔍 Esperando elementos críticos en: ${window.location.href}`);
    
    while (Date.now() - startTime < maxWaitTime) {
      // Verificar si el chat está disponible
      const chatInput = this.findElement(this.selectors.chatInput);
      const playerContainer = this.findElement(this.selectors.playerContainer);
      
      if (chatInput || playerContainer) {
        const foundElements = [];
        if (chatInput) foundElements.push('chat input');
        if (playerContainer) foundElements.push('player container');
        console.log(`✅ Elementos críticos encontrados: ${foundElements.join(', ')}`);
        return;
      }
      
      // Log progreso cada 5 segundos
      const elapsed = Date.now() - startTime;
      if (elapsed % 5000 < 1000) {
        console.log(`⏳ Esperando elementos... (${Math.floor(elapsed/1000)}s/${Math.floor(maxWaitTime/1000)}s)`);
      }
      
      await this.sleep(1000);
    }
    
    console.log(`⚠️ Timeout esperando elementos críticos en: ${window.location.href}`);
    console.log('🔍 Selectores probados:', {
      chatInput: this.selectors.chatInput,
      playerContainer: this.selectors.playerContainer
    });
  }

  findElement(selectors, contextNode = document) {
    for (const selector of selectors) {
      const element = contextNode.querySelector(selector);
      if (element) return element;
    }
    return null;
  }

  setupMutationObservers() {
    // Observer para el chat (ligero)
    this.observeChat();
    
    // Observers pesados desactivables por rendimiento
    if (this.enableHeavyObservers) {
      this.observePlayer();
      this.observeErrors();
    }
  }

  observeChat() {
    const chatContainer = this.findElement(this.selectors.chatContainer);
    if (!chatContainer) return;
    
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        // Detectar reglas del chat
        if (mutation.addedNodes) {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              this.handleChatRules(node);
            }
          });
        }
      });
    });
    
    observer.observe(chatContainer, {
      childList: true,
      subtree: true
    });
    
    this.observers.push(observer);
    console.log('👁️ Observer del chat configurado');
  }

  observePlayer() {
    const playerContainer = this.findElement(this.selectors.playerContainer);
    if (!playerContainer) return;
    
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        // Detectar errores del reproductor
        this.checkPlayerErrors();
        
        // Verificar estado de pausa
        setTimeout(() => this.checkPlayerState(), 1000);
      });
    });
    
    observer.observe(playerContainer, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'data-a-target']
    });
    
    this.observers.push(observer);
    console.log('👁️ Observer del reproductor configurado');
  }

  observeErrors() {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.addedNodes) {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              this.checkForErrors(node);
            }
          });
        }
      });
    });
    
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
    
    this.observers.push(observer);
    console.log('👁️ Observer de errores configurado');
  }

  async sendChatMessage() {
    try {
      console.log('💬 Intentando enviar mensaje al chat...');
      
      // Obtener comentario aleatorio
      const comment = await this.getRandomComment();
      if (!comment) {
        throw new Error('No se pudo obtener comentario');
      }
      
      // Encontrar input del chat con selectores más específicos
      const chatInput = this.findChatInput();
      if (!chatInput) {
        console.log('❌ Input del chat no encontrado');
        throw new Error('Input del chat no encontrado');
      }
      
      console.log(`✅ Chat input encontrado: ${chatInput.tagName}${chatInput.className ? '.' + chatInput.className.split(' ')[0] : ''}`);
      
      // Verificar si el chat está habilitado
      if (chatInput.disabled || chatInput.readOnly) {
        throw new Error('Chat deshabilitado');
      }

      // Evitar envíos concurrentes que corrompen el estado del editor
      if (this.isTyping || this.isSending) {
        console.log('⏳ Ya hay una operación de escritura/envío en curso. Cancelando.');
        return { success: false, error: 'Operación en curso' };
      }
      
      // Detectar restricciones del chat antes de interactuar
      const restriction = this.detectChatRestrictions(chatInput);
      if (!restriction.allowed) {
        console.warn('🚫 Restricción de chat detectada:', restriction.reason);
        return { success: false, error: `Restricción: ${restriction.reason}` };
      }
      
      // Limpiar cualquier contenido previo y preparar para nueva inserción
      await this.clearChatInput(chatInput);
      
      // Simular escritura carácter por carácter (siempre)
      this.isTyping = true;
      const success = await this.simulateTyping(chatInput, comment);
      this.isTyping = false;
      if (!success) {
        throw new Error('No se pudo insertar el texto en el chat');
      }
      
      // Esperar un poco para simular escritura humana
      await this.sleep(Math.random() * 500 + 200);
      
      // Enviar mensaje usando Enter (método más confiable)
      this.isSending = true;
      await this.sendMessage(chatInput);
      this.isSending = false;
      
      console.log('✅ Mensaje enviado:', comment);
      
      // Notificar al background script
      chrome.runtime.sendMessage({ 
        action: 'commentSent',
        comment: comment
      });
      
      return { success: true, comment: comment };
      
    } catch (error) {
      console.error('❌ Error enviando mensaje:', error);
      this.isTyping = false;
      this.isSending = false;
      return { success: false, error: error.message };
    }
  }

  findChatInput() {
    // Selectores más específicos y ordenados por preferencia
    const specificSelectors = [
      'div[data-a-target="chat-input"] div[contenteditable="true"][role="textbox"]',
      'div[data-slate-editor="true"][contenteditable="true"][role="textbox"]',
      '[data-a-target="chat-input"] [contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      // Respaldo si Twitch vuelve a textarea
      'textarea[data-a-target="chat-input"]',
      '.chat-input textarea',
      '.chat-wysiwyg-input__editor textarea'
    ];
    
    for (const selector of specificSelectors) {
      const element = document.querySelector(selector);
      if (element && this.isValidChatInput(element)) {
        return element;
      }
    }
    
    return null;
  }

  ensureChatReady() {
    try {
      // Abrir chat si está colapsado (algunas UIs muestran un botón para abrir el chat)
      const openButtons = [
        'button[data-a-target="right-column__toggle-collapse-btn"]',
        'button[aria-label*="Show Chat"]',
        'button[aria-label*="Mostrar chat"]',
        'button[aria-label*="Expand"]'
      ];
      for (const sel of openButtons) {
        const btn = document.querySelector(sel);
        if (btn && btn.offsetParent !== null) {
          btn.click();
          break;
        }
      }
    } catch (_) {}
  }

  isValidChatInput(element) {
    // Verificar que es un elemento válido del chat de Twitch
    if (!element) return false;
    
    // Debe ser contenteditable o un textarea válido
    const isEditable = element.isContentEditable || element.getAttribute('contenteditable') === 'true' || element.tagName === 'TEXTAREA';
    if (!isEditable) return false;
    
    // Debe estar visible y no estar disabled
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    
    // Verificar que está dentro del contenedor de chat
    const chatContainer = element.closest('[data-a-target="chat-input"]') || 
                          element.closest('.chat-input') ||
                          element.closest('.chat-wysiwyg-input');
    
    return !!chatContainer;
  }

  async clearChatInput(chatInput) {
    try {
      // Enfocar el input primero
      this.simulateFocusClick(chatInput);
      await this.sleep(50);

      // Seleccionar todo y borrar vía comandos del editor (sin tocar DOM directamente)
      if (document.execCommand) {
        document.execCommand('selectAll', false, null);
        // Simular beforeinput de borrado para editores tipo Slate
        const before = new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'deleteContentBackward',
          composed: true
        });
        chatInput.dispatchEvent(before);
        document.execCommand('delete', false, null);
        const inputEvt = new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'deleteContentBackward',
          composed: true
        });
        chatInput.dispatchEvent(inputEvt);
      }
      
      await this.sleep(80);
      this.placeCaretAtEnd(chatInput);
    } catch (error) {
      console.warn('Advertencia limpiando input:', error);
      // No realizar escrituras directas en contentEditable (evita romper Slate)
    }
  }

  async insertTextIntoChat(chatInput, text) {
    // Forzar siempre la simulación carácter por carácter
    return this.simulateTyping(chatInput, text);
  }

  async simulateTyping(chatInput, text) {
    try {
      this.simulateFocusClick(chatInput);
      this.placeCaretAtEnd(chatInput);
      
      // Iniciar composición para simular IME/entrada humana
      const compStart = new CompositionEvent('compositionstart', { bubbles: true });
      chatInput.dispatchEvent(compStart);
      
      for (const char of text) {
        // Tecla hacia abajo (keydown)
        const kd = new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          key: char,
          code: 'Key' + (char.toUpperCase().match(/[A-Z]/) ? char.toUpperCase() : 'Unknown'),
          charCode: char.charCodeAt(0),
          keyCode: char.charCodeAt(0),
          which: char.charCodeAt(0),
          composed: true
        });
        chatInput.dispatchEvent(kd);
        // Notificar intención de insertar
        const beforeEvt = new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: char,
          composed: true
        });
        chatInput.dispatchEvent(beforeEvt);
        
        if (document.execCommand) {
          document.execCommand('insertText', false, char);
        }
        
        const compUpdate = new CompositionEvent('compositionupdate', { data: char, bubbles: true });
        chatInput.dispatchEvent(compUpdate);

        // keypress
        const kp = new KeyboardEvent('keypress', {
          bubbles: true,
          cancelable: true,
          key: char,
          code: 'Key' + (char.toUpperCase().match(/[A-Z]/) ? char.toUpperCase() : 'Unknown'),
          charCode: char.charCodeAt(0),
          keyCode: char.charCodeAt(0),
          which: char.charCodeAt(0),
          composed: true
        });
        chatInput.dispatchEvent(kp);

        const inputEvt = new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: char,
          composed: true
        });
        chatInput.dispatchEvent(inputEvt);
        
        // keyup
        const ku = new KeyboardEvent('keyup', {
          bubbles: true,
          cancelable: true,
          key: char,
          code: 'Key' + (char.toUpperCase().match(/[A-Z]/) ? char.toUpperCase() : 'Unknown'),
          charCode: char.charCodeAt(0),
          keyCode: char.charCodeAt(0),
          which: char.charCodeAt(0),
          composed: true
        });
        chatInput.dispatchEvent(ku);
        
        await this.sleep(Math.random() * 60 + 30);
        this.placeCaretAtEnd(chatInput);
      }

      const compEnd = new CompositionEvent('compositionend', { bubbles: true });
      chatInput.dispatchEvent(compEnd);
      
      const finalText = (chatInput.textContent || chatInput.innerText || '').trim();
      if (finalText && finalText.includes(text)) {
        console.log('✅ Texto insertado con simulateTyping/execCommand');
        return true;
      }
      return false;
    } catch (error) {
      console.error('Error en simulateTyping:', error);
      return false;
    }
  }

  async sendMessage(chatInput) {
    try {
      // Asegurar que el input esté enfocado
      this.simulateFocusClick(chatInput);
      await this.sleep(100);
      
      // Secuencia de teclas Enter más completa
      const kd = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        composed: true
      });
      const kp = new KeyboardEvent('keypress', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        composed: true
      });
      const ku = new KeyboardEvent('keyup', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        composed: true
      });
      const sentDown = chatInput.dispatchEvent(kd);
      chatInput.dispatchEvent(kp);
      chatInput.dispatchEvent(ku);
      console.log(sentDown ? '✅ Evento Enter enviado' : '⚠️ Evento Enter cancelado');

      // Enviar Enter también en el contenedor por si el handler está en el wrapper
      const container = chatInput.closest('[data-a-target="chat-input"]') || chatInput.parentElement;
      if (container) {
        container.dispatchEvent(kd);
        container.dispatchEvent(kp);
        container.dispatchEvent(ku);
      }
      
      // Pausa para permitir procesamiento
      await this.sleep(150);
      
      // Respaldo: usar botón de envío si existe
      setTimeout(() => {
        const sendButton = document.querySelector('button[data-a-target="chat-send-button"]');
        if (sendButton && !sendButton.disabled && sendButton.getAttribute('aria-disabled') !== 'true') {
          console.log('🔄 Usando botón de envío como respaldo');
          sendButton.click();
        }
      }, 350);
      
    } catch (error) {
      console.error('Error enviando mensaje:', error);
    }
  }

  placeCaretAtEnd(element) {
    try {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    } catch (_) {}
  }

  simulateFocusClick(element) {
    try {
      const rect = element.getBoundingClientRect();
      const clientX = rect.left + Math.min(10, Math.max(1, rect.width / 3));
      const clientY = rect.top + Math.min(10, Math.max(1, rect.height / 2));
      const opts = { bubbles: true, cancelable: true, composed: true, clientX, clientY };
      element.dispatchEvent(new MouseEvent('mousedown', opts));
      element.dispatchEvent(new MouseEvent('mouseup', opts));
      element.dispatchEvent(new MouseEvent('click', opts));
      element.focus();
    } catch (_) {
      try { element.focus(); } catch (_) {}
    }
  }

  detectChatRestrictions(chatInput) {
    try {
      const container = chatInput.closest('[data-a-target="chat-input"]') || 
                        chatInput.closest('.chat-input') ||
                        chatInput.closest('.chat-wysiwyg-input') ||
                        document.body;
      const text = (container.textContent || '').toLowerCase();
      
      const restrictions = [
        { key: 'followers only', patterns: ['followers-only', 'followers only', 'solo seguidores', 'seguidores'] },
        { key: 'subscribers only', patterns: ['subscribers-only', 'subscribers only', 'solo suscriptores', 'suscriptores'] },
        { key: 'verification required', patterns: ['verify your account', 'verification required', 'verifica tu cuenta', 'verificación'] },
        { key: 'chat disabled', patterns: ['chat is disabled', 'chat deshabilitado', 'you are banned', 'has sido bloqueado'] },
      ];
      for (const r of restrictions) {
        if (r.patterns.some(p => text.includes(p))) {
          return { allowed: false, reason: r.key };
        }
      }
      // Si el botón de enviar está deshabilitado, reportar
      const sendButton = document.querySelector('button[data-a-target="chat-send-button"]');
      if (sendButton && (sendButton.disabled || sendButton.getAttribute('aria-disabled') === 'true')) {
        return { allowed: false, reason: 'send button disabled' };
      }
      return { allowed: true };
    } catch (_) {
      return { allowed: true };
    }
  }

  async getRandomComment() {
    try {
      const response = await fetch(chrome.runtime.getURL('comments.json'));
      const data = await response.json();
      
      if (!data.comments || data.comments.length === 0) {
        throw new Error('No hay comentarios disponibles');
      }
      
      const randomIndex = Math.floor(Math.random() * data.comments.length);
      return data.comments[randomIndex];
      
    } catch (error) {
      console.error('Error cargando comentarios:', error);
      // Fallback comments
      const fallbackComments = [
        '¡Excelente stream! 🎮',
        '¡Sigue así! 👏',
        'Me encanta este juego 😄',
        '¡Qué buena jugada! 🔥',
        'Saludos desde el chat automático 👋'
      ];
      
      return fallbackComments[Math.floor(Math.random() * fallbackComments.length)];
    }
  }

  handleChatRules(contextNode = document) {
    const rulesButton = this.findElement(this.selectors.chatRulesButton, contextNode);
    if (rulesButton) {
      console.log('📋 Modal de reglas detectado, aceptando...');
      
      setTimeout(() => {
        rulesButton.click();
        console.log('✅ Reglas del chat aceptadas');
      }, Math.random() * 2000 + 1000); // 1-3 segundos delay
    }
  }

  startPlayerMonitoring() {
    // Monitoreo ligero cada 60 segundos para minimizar impacto
    const runMonitor = () => {
      if (!this.isInitialized) return;
      this.monitorPlayerOnce();
    };

    // Primera ejecución inmediata
    setTimeout(runMonitor, 2000);

    const monitorInterval = setInterval(() => {
      if (!this.isInitialized) {
        clearInterval(monitorInterval);
        return;
      }
      runMonitor();
    }, 60000);
    
    console.log('🎬 Monitoreo del reproductor (ligero) iniciado (cada 60s)');
  }

  monitorPlayerOnce() {
    try {
      const video = this.getVideoElement();
      const now = Date.now();
      
      // 1) Detectar pausas y reanudar
      let isPaused = false;
      if (video) {
        isPaused = video.paused === true;
      } else {
        // Respaldo con botón
        const playPauseButton = this.findElement(this.selectors.playPauseButton);
        if (playPauseButton) {
          const label = playPauseButton.getAttribute('aria-label') || '';
          isPaused = /play/i.test(label) || playPauseButton.classList.contains('player-play') || !!playPauseButton.querySelector('[data-a-target="player-play-button"]');
        }
      }
      if (isPaused) {
        this.tryResumePlayback();
      }

      // 2) Detectar errores del reproductor
      let hasError = false;
      if (video && video.error) {
        hasError = true;
      } else {
        hasError = this.hasErrorOverlay();
      }

      // 3) Detectar estancamiento (tiempo no avanza)
      if (!isPaused && video && Number.isFinite(video.currentTime)) {
        if (this.lastVideoTime != null) {
          const deltaT = (now - (this.lastVideoCheckTs || now)) / 1000;
          const advanced = video.currentTime - this.lastVideoTime;
          // Si pasó al menos 30s y avanzó < 1s, considerar estancado
          if (deltaT > 30 && advanced < 1) {
            hasError = true;
          }
        }
        this.lastVideoTime = video.currentTime;
        this.lastVideoCheckTs = now;
      }

      if (hasError) {
        this.playerErrorCount++;
        console.log(`❌ Posible error de reproducción (${this.playerErrorCount}/${this.maxPlayerErrors})`);
        if (this.playerErrorCount >= this.maxPlayerErrors) {
          console.log('🔄 Demasiados errores detectados, recargando página...');
          this.reloadPage();
          return;
        }
      } else {
        // Resetear contador si todo va bien
        this.playerErrorCount = 0;
      }
    } catch (e) {
      console.warn('Monitor de reproductor falló:', e);
    }
  }

  getVideoElement() {
    try {
      const player = this.findElement(this.selectors.playerContainer) || document;
      return player.querySelector('video');
    } catch (_) { return null; }
  }

  tryResumePlayback() {
    const playPauseButton = this.findElement(this.selectors.playPauseButton);
    if (playPauseButton) {
      setTimeout(() => {
        try { playPauseButton.click(); } catch (_) {}
      }, Math.random() * 3000 + 1000);
      console.log('▶️ Intentando reanudar reproducción mediante botón');
      return;
    }
    // Respaldo: intentar llamar a play() en el video (puede requerir gesto de usuario)
    const video = this.getVideoElement();
    if (video && video.paused) {
      try {
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        console.log('▶️ Intentando reanudar reproducción vía video.play()');
      } catch (_) {}
    }
  }

  hasErrorOverlay() {
    const errorMessages = [
      'Error #2000',
      'Error #3000',
      'Network error',
      'Media decode error',
      'Playback error'
    ];
    const errorOverlay = this.findElement(this.selectors.errorOverlay) || document.querySelector('[role="alert"]');
    if (!errorOverlay) return false;
    const errorText = errorOverlay.textContent || '';
    return errorMessages.some(msg => errorText.includes(msg));
  }

  checkPlayerState() {
    const playPauseButton = this.findElement(this.selectors.playPauseButton);
    if (!playPauseButton) return;
    
    // Verificar si el stream está pausado
    const isPaused = playPauseButton.getAttribute('aria-label')?.includes('Play') ||
                    playPauseButton.classList.contains('player-play') ||
                    playPauseButton.querySelector('[data-a-target="player-play-button"]');
    
    if (isPaused) {
      console.log('⏸️ Stream pausado, reanudando...');
      
      setTimeout(() => {
        playPauseButton.click();
        console.log('▶️ Reproducción reanudada');
      }, Math.random() * 3000 + 1000); // 1-4 segundos delay
    }
  }

  checkPlayerErrors() {
    const errorMessages = [
      'Error #2000',
      'Error #3000',
      'Network error',
      'Media decode error',
      'Playback error'
    ];
    
    const errorOverlay = this.findElement(this.selectors.errorOverlay);
    if (errorOverlay) {
      const errorText = errorOverlay.textContent || '';
      
      const hasError = errorMessages.some(errorMsg => 
        errorText.includes(errorMsg)
      );
      
      if (hasError) {
        this.playerErrorCount++;
        console.log(`❌ Error del reproductor detectado (${this.playerErrorCount}/${this.maxPlayerErrors}):`, errorText);
        
        if (this.playerErrorCount >= this.maxPlayerErrors) {
          console.log('🔄 Demasiados errores, recargando página...');
          this.reloadPage();
        }
      }
    }
  }

  checkForErrors(node) {
    const errorKeywords = [
      'error',
      'failed',
      'network',
      'timeout',
      'unavailable'
    ];
    
    const text = node.textContent?.toLowerCase() || '';
    const hasError = errorKeywords.some(keyword => text.includes(keyword));
    
    if (hasError && (text.includes('2000') || text.includes('3000'))) {
      console.log('🚨 Error crítico detectado:', text);
      
      // Reportar error al background script
      chrome.runtime.sendMessage({
        action: 'pageError',
        error: text
      });
      
      // Considerar recarga después de múltiples errores
      setTimeout(() => this.reloadPage(), 5000);
    }
  }

  reloadPage() {
    console.log('🔄 Recargando página debido a errores...');
    window.location.reload();
  }

  isLivePage() {
    const url = window.location.href;
    
    // Verificar que es una página de Twitch
    if (!url.includes('twitch.tv/')) return false;
    
    // Excluir páginas que no son de canales live
    const excludePatterns = [
      '/directory/',
      '/settings/',
      '/inventory/',
      '/wallet/',
      '/subscriptions/',
      '/following/',
      '/browse/',
      '/search/',
      '/videos/',
      '/clips/',
      '/about/',
      '/schedule/'
    ];
    
    return !excludePatterns.some(pattern => url.includes(pattern));
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  cleanup() {
    // Limpiar observers
    this.observers.forEach(observer => {
      observer.disconnect();
    });
    this.observers = [];
    
    this.isInitialized = false;
    this.retryCount = 0;
    this.playerErrorCount = 0;
    
    console.log('🧹 Content script limpiado');
  }
}

// Inicializar content script
new TwitchAutoChatContent();
