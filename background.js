// Background Service Worker para Twitch Auto Chat
// Maneja timers persistentes, comunicación y lógica principal

class TwitchAutoChatBackground {
  constructor() {
    this.timerAlarmName = 'twitchAutoChat';
    this.storageKeys = {
      isActive: 'isActive',
      nextCommentTime: 'nextCommentTime',
      minInterval: 'minInterval',
      maxInterval: 'maxInterval',
      totalComments: 'totalComments',
      lastActivity: 'lastActivity'
    };
    
    // CAMBIO: Utilidades promisificadas para APIs chrome.* (compatibilidad amplia MV3)
    this.storageGet = (keys) => new Promise((resolve, reject) => {
      try {
        chrome.storage.local.get(keys, (result) => {
          if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
          resolve(result || {});
        });
      } catch (e) { reject(e); }
    });
    this.storageSet = (items) => new Promise((resolve, reject) => {
      try {
        chrome.storage.local.set(items, () => {
          if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
          resolve(true);
        });
      } catch (e) { reject(e); }
    });
    this.storageRemove = (keys) => new Promise((resolve, reject) => {
      try {
        chrome.storage.local.remove(keys, () => {
          if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
          resolve(true);
        });
      } catch (e) { reject(e); }
    });
    this.tabsQuery = (queryInfo) => new Promise((resolve, reject) => {
      try {
        chrome.tabs.query(queryInfo, (tabs) => {
          if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
          resolve(tabs || []);
        });
      } catch (e) { reject(e); }
    });
    this.tabsSendMessage = (tabId, message, options) => new Promise((resolve, reject) => {
      try {
        chrome.tabs.sendMessage(tabId, message, options, (response) => {
          if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
          resolve(response);
        });
      } catch (e) { reject(e); }
    });
    this.scriptingExecuteScript = (details) => new Promise((resolve, reject) => {
      try {
        chrome.scripting.executeScript(details, (results) => {
          if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
          resolve(results);
        });
      } catch (e) { reject(e); }
    });

    this.init();
  }

  init() {
    // Configurar listeners de eventos
    chrome.runtime.onInstalled.addListener(() => this.onInstalled());
    // CAMBIO: Restaurar temporizador al iniciar el perfil del navegador
    if (chrome.runtime.onStartup) {
      chrome.runtime.onStartup.addListener(() => this.restoreTimer());
    }
    // Protección por si el permiso no está disponible o el API no carga correctamente
    // CAMBIO: uso de optional chaining para evitar TypeError si chrome.alarms no está disponible
    chrome.alarms?.onAlarm?.addListener((alarm) => this.onAlarm(alarm));
    if (!chrome.alarms || !chrome.alarms.onAlarm) {
      console.warn('API chrome.alarms no disponible. ¿Falta el permiso "alarms" o el Service Worker falló al registrarse?');
    }
    // CAMBIO: devolver true de forma síncrona para mantener el canal abierto y evitar lastError en popup
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true;
    });
    chrome.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => 
      this.onTabUpdated(tabId, changeInfo, tab)
    );

    // CAMBIO: asegurar restauración del temporizador al levantar el SW
    this.restoreTimer();
  }

  async onInstalled() {
    console.log('Twitch Auto Chat instalado');
    
    // Configuración inicial - EXTENSIÓN ACTIVADA POR DEFECTO
    const defaultSettings = {
      [this.storageKeys.isActive]: true, // CAMBIO: activada por defecto
      [this.storageKeys.minInterval]: 15, // minutos
      [this.storageKeys.maxInterval]: 120, // minutos
      [this.storageKeys.totalComments]: 0,
      [this.storageKeys.lastActivity]: Date.now()
    };

    // Solo establecer valores por defecto si no existen
    const existingData = await this.storageGet(Object.keys(defaultSettings)); // CAMBIO
    const newSettings = {};
    
    for (const [key, defaultValue] of Object.entries(defaultSettings)) {
      if (!(key in existingData)) {
        newSettings[key] = defaultValue;
      }
    }

    if (Object.keys(newSettings).length > 0) {
      await this.storageSet(newSettings); // CAMBIO
      
      // Si es una instalación nueva y está activada por defecto, programar primer comentario
      if (newSettings[this.storageKeys.isActive]) {
        console.log('🚀 Extensión activada por defecto - programando primer comentario...');
        await this.scheduleNextComment();
      }
    }

    // Restaurar timer si estaba activo (para actualizaciones/reinicios)
    await this.restoreTimer();
  }

  async onAlarm(alarm) {
    if (alarm.name === this.timerAlarmName) {
      console.log('⏰ Timer activado - enviando comentario');
      await this.sendCommentToActiveTab();
      await this.scheduleNextComment();
    }
  }

  async onTabUpdated(tabId, changeInfo, tab) {
    // Verificar si es una página de Twitch y si cambió la URL
    if (changeInfo.url && this.isTwitchPage(changeInfo.url)) {
      // Dar tiempo para que la página cargue
      setTimeout(async () => {
        const data = await this.storageGet(this.storageKeys.isActive); // CAMBIO
        const isActive = data[this.storageKeys.isActive]; // CAMBIO
        if (isActive) {
          // CAMBIO: iniciar o restaurar timer si no existe o está vencido al entrar a un canal
          try {
            const result = await this.storageGet(this.storageKeys.nextCommentTime); // CAMBIO
            const next = result[this.storageKeys.nextCommentTime];
            if (!next || next <= Date.now()) {
              await this.scheduleNextComment();
            }
          } catch (e) {
            console.warn('No se pudo validar temporizador al entrar al canal:', e);
          }
          // Notificar al content script que se reinicie
          try {
            await this.tabsSendMessage(tabId, { action: 'reinitialize', url: changeInfo.url }); // CAMBIO
          } catch (error) {
            console.log('Error enviando mensaje de reinicialización:', error);
          }
        }
      }, 2000);
    }
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.action) {
        case 'getStatus':
          sendResponse(await this.getStatus());
          break;
          
        case 'toggleActive':
          sendResponse(await this.toggleActive());
          break;
          
        case 'sendCommentNow':
          await this.sendCommentToActiveTab();
          sendResponse({ success: true });
          break;
          
        case 'updateSettings':
          await this.updateSettings(message.settings);
          sendResponse({ success: true });
          break;
          
        case 'commentSent':
          await this.onCommentSent();
          sendResponse({ success: true });
          break;
          
        case 'pageError':
          await this.handlePageError(message.error);
          sendResponse({ success: true });
          break;
          
        default:
          sendResponse({ error: 'Acción desconocida' });
      }
    } catch (error) {
      console.error('Error manejando mensaje:', error);
      sendResponse({ error: error.message });
    }
    
    return true; // Mantener canal abierto para respuesta asíncrona
  }

  async getStatus() {
    const data = await this.storageGet([
      this.storageKeys.isActive,
      this.storageKeys.nextCommentTime,
      this.storageKeys.totalComments
    ]); // CAMBIO

    const nextCommentTime = data[this.storageKeys.nextCommentTime] || 0;
    const now = Date.now();
    const timeRemaining = Math.max(0, nextCommentTime - now);

    return {
      isActive: data[this.storageKeys.isActive] || false,
      timeRemaining: timeRemaining,
      totalComments: data[this.storageKeys.totalComments] || 0,
      nextCommentTime: nextCommentTime
    };
  }

  async toggleActive() {
    const current = await this.storageGet(this.storageKeys.isActive); // CAMBIO
    const newState = !current[this.storageKeys.isActive]; // CAMBIO
    
    await this.storageSet({ [this.storageKeys.isActive]: newState }); // CAMBIO
    
    if (newState) {
      await this.scheduleNextComment();
      console.log('✅ Extension activada');
    } else {
      // CAMBIO: chrome.alarms.clear no es promesa; no usar await
      chrome.alarms?.clear?.(this.timerAlarmName);
      await this.storageRemove(this.storageKeys.nextCommentTime); // CAMBIO
      console.log('⏹️ Extension desactivada');
    }
    
    return { isActive: newState };
  }

  async scheduleNextComment() {
    const data = await chrome.storage.local.get([
      this.storageKeys.minInterval,
      this.storageKeys.maxInterval
    ]);
    
    const minMinutes = data[this.storageKeys.minInterval] || 15;
    const maxMinutes = data[this.storageKeys.maxInterval] || 120;
    
    // Generar intervalo aleatorio
    const randomMinutes = Math.floor(Math.random() * (maxMinutes - minMinutes + 1)) + minMinutes;
    const nextTime = Date.now() + (randomMinutes * 60 * 1000);
    
    // Crear alarma con manejo de errores (no es promesa en MV3)
    try {
      chrome.alarms?.create?.(this.timerAlarmName, { when: nextTime }); // CAMBIO
    } catch (error) {
      console.error('Error en chrome.alarms.create:', error);
      return { error: error.message };
    }
    
    // Guardar tiempo para persistencia
    await this.storageSet({ [this.storageKeys.nextCommentTime]: nextTime }); // CAMBIO
    
    console.log(`⏱️ Próximo comentario en ${randomMinutes} minutos`);
    
    return { nextCommentTime: nextTime, intervalMinutes: randomMinutes };
  }

  async restoreTimer() {
    const data = await this.storageGet([
      this.storageKeys.isActive,
      this.storageKeys.nextCommentTime
    ]); // CAMBIO
    
    // CAMBIO: activar por defecto si no existe la clave isActive
    if (data[this.storageKeys.isActive] === undefined) {
      await this.storageSet({ [this.storageKeys.isActive]: true }); // CAMBIO
      console.log('⚙️ isActive no definido. Activando por defecto.');
      // Programar primer comentario inmediato si no hay temporizador
      await this.scheduleNextComment();
      return;
    }
    
    if (data[this.storageKeys.isActive] && data[this.storageKeys.nextCommentTime]) {
      const now = Date.now();
      const nextTime = data[this.storageKeys.nextCommentTime];
      
      if (nextTime > now) {
        // El timer aún no ha expirado, restaurarlo
        try {
          chrome.alarms?.create?.(this.timerAlarmName, { when: nextTime }); // CAMBIO
        } catch (e) {
          console.error('Error restaurando alarma:', e);
        }
        console.log('🔄 Timer restaurado');
      } else {
        // El timer expiró mientras estaba cerrado, enviar comentario ahora
        console.log('⏰ Timer expirado durante inactividad - enviando comentario');
        await this.sendCommentToActiveTab();
        await this.scheduleNextComment();
      }
    }
  }

  async sendCommentToActiveTab() {
    try {
      // Buscar pestaña activa de Twitch
      const tabs = await this.tabsQuery({ url: 'https://www.twitch.tv/*', active: true, currentWindow: true }); // CAMBIO
      
      if (tabs.length === 0) {
        // No hay pestañas activas de Twitch, buscar cualquier pestaña de Twitch
        const allTwitchTabs = await this.tabsQuery({ url: 'https://www.twitch.tv/*' }); // CAMBIO
        
        if (allTwitchTabs.length > 0) {
          await this.sendCommentToTab(allTwitchTabs[0]);
        } else {
          console.log('❌ No hay pestañas de Twitch abiertas');
        }
      } else {
        await this.sendCommentToTab(tabs[0]);
      }
    } catch (error) {
      console.error('Error enviando comentario:', error);
    }
  }

  async sendCommentToTab(tab) {
    try {
      // Verificar que es una página de canal live
      if (!this.isTwitchLivePage(tab.url)) {
        console.log('⚠️ No es una página de canal en vivo');
        return;
      }

      // Enviar mensaje al content script
      await this.tabsSendMessage(tab.id, { action: 'sendComment' }); // CAMBIO
      
      console.log(`📨 Comando enviado al content script en tab ${tab.id} (${tab.url})`);
      
    } catch (error) {
      console.error(`Error comunicando con content script en tab ${tab.id} (${tab.url}):`, error);
      
      // Si hay error de comunicación, intentar reinyectar el script
      try {
        console.log('🔄 Intentando reinyectar content script...');
        await this.scriptingExecuteScript({ target: { tabId: tab.id }, files: ['content.js'] }); // CAMBIO
        
        console.log('✅ Content script reinyectado exitosamente');
        
        // Reintentar envío
        setTimeout(async () => {
          try {
            await this.tabsSendMessage(tab.id, { action: 'sendComment' }); // CAMBIO
            console.log('✅ Reintento de envío exitoso');
          } catch (retryError) {
            console.error('❌ Error en reintento:', retryError);
          }
        }, 1000);
        
      } catch (injectError) {
        console.error('❌ Error reinyectando script:', injectError);
      }
    }
  }

  async onCommentSent() {
    // Incrementar contador
    const data = await this.storageGet(this.storageKeys.totalComments); // CAMBIO
    const newTotal = (data[this.storageKeys.totalComments] || 0) + 1; // CAMBIO
    
    await this.storageSet({ [this.storageKeys.totalComments]: newTotal, [this.storageKeys.lastActivity]: Date.now() }); // CAMBIO
    
    console.log(`✅ Comentario #${newTotal} enviado exitosamente`);
  }

  async handlePageError(error) {
    console.error('❌ Error reportado desde página:', error);
    // Aquí se podrían implementar estrategias adicionales de recuperación
  }

  async updateSettings(settings) {
    const updates = {};
    
    if (settings.minInterval !== undefined) {
      updates[this.storageKeys.minInterval] = Math.max(1, settings.minInterval);
    }
    
    if (settings.maxInterval !== undefined) {
      updates[this.storageKeys.maxInterval] = Math.max(settings.minInterval || 1, settings.maxInterval);
    }
    
    await this.storageSet(updates); // CAMBIO
    
    // Si está activo, reprogramar con nuevos intervalos
    const data = await this.storageGet(this.storageKeys.isActive); // CAMBIO
    if (data[this.storageKeys.isActive]) {
      // CAMBIO: chrome.alarms.clear no es promesa; no usar await
      chrome.alarms?.clear?.(this.timerAlarmName);
      await this.scheduleNextComment();
    }
  }

  isTwitchPage(url) {
    return url && url.includes('twitch.tv/');
  }

  isTwitchLivePage(url) {
    if (!url) return false;
    
    // Excluir páginas que no son de canales live
    const excludePatterns = [
      '/directory/',
      '/settings/',
      '/inventory/',
      '/wallet/',
      '/subscriptions/',
      '/following/',
      '/browse/',
      '/search/'
    ];
    
    return this.isTwitchPage(url) && 
           !excludePatterns.some(pattern => url.includes(pattern));
  }
}

// Inicializar el background service
new TwitchAutoChatBackground();
