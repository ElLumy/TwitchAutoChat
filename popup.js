// Popup Script para Twitch Auto Chat
// Maneja la interfaz de usuario y comunicación con background script

class TwitchAutoChatPopup {
  constructor() {
    this.isLoading = false;
    this.updateInterval = null;
    this.startTime = Date.now();
    
    // Referencias a elementos del DOM
    this.elements = {
      statusText: document.getElementById('statusText'),
      statusDot: document.getElementById('statusDot'),
      timerDisplay: document.getElementById('timerDisplay'),
      totalComments: document.getElementById('totalComments'),
      sessionTime: document.getElementById('sessionTime'),
      toggleBtn: document.getElementById('toggleBtn'),
      toggleText: document.getElementById('toggleText'),
      sendNowBtn: document.getElementById('sendNowBtn'),
      settingsBtn: document.getElementById('settingsBtn'),
      errorMessage: document.getElementById('errorMessage'),
      successMessage: document.getElementById('successMessage'),
      
      // Settings panel
      settingsPanel: document.getElementById('settingsPanel'),
      minInterval: document.getElementById('minInterval'),
      maxInterval: document.getElementById('maxInterval'),
      saveSettingsBtn: document.getElementById('saveSettingsBtn'),
      cancelSettingsBtn: document.getElementById('cancelSettingsBtn')
    };
    
    this.init();
  }

  async init() {
    console.log('🚀 Popup inicializado');
    
    // Configurar event listeners
    this.setupEventListeners();
    
    // Cargar estado inicial
    await this.loadCurrentStatus();
    
    // Iniciar actualizaciones periódicas
    this.startPeriodicUpdates();
    
    // Cargar configuración
    await this.loadSettings();
  }

  setupEventListeners() {
    // Botón toggle principal
    this.elements.toggleBtn.addEventListener('click', () => this.handleToggle());
    
    // Botón enviar ahora
    this.elements.sendNowBtn.addEventListener('click', () => this.handleSendNow());
    
    // Botón configuración
    this.elements.settingsBtn.addEventListener('click', () => this.showSettings());
    
    // Settings panel
    this.elements.saveSettingsBtn.addEventListener('click', () => this.saveSettings());
    this.elements.cancelSettingsBtn.addEventListener('click', () => this.hideSettings());
    
    // Validación de inputs
    this.elements.minInterval.addEventListener('input', () => this.validateIntervals());
    this.elements.maxInterval.addEventListener('input', () => this.validateIntervals());
  }

  async loadCurrentStatus() {
    try {
      const response = await this.sendMessage({ action: 'getStatus' });
      if (response) {
        this.updateUI(response);
      }
    } catch (error) {
      console.error('Error cargando estado:', error?.message || error);
      this.showError('Error cargando estado de la extensión');
    }
  }

  async handleToggle() {
    if (this.isLoading) return;
    
    try {
      this.setLoading(true);
      
      const response = await this.sendMessage({ action: 'toggleActive' });
      if (response) {
        this.updateUI(response);
        this.showSuccess(response.isActive ? 'Extensión activada' : 'Extensión desactivada');
      }
    } catch (error) {
      console.error('Error toggling:', error?.message || error);
      this.showError('Error cambiando estado de la extensión');
    } finally {
      this.setLoading(false);
    }
  }

  async handleSendNow() {
    if (this.isLoading) return;
    
    try {
      this.setLoading(true);
      
      const response = await this.sendMessage({ action: 'sendCommentNow' });
      if (response && response.success) {
        this.showSuccess('Comentario enviado exitosamente');
        // Actualizar estado después del envío
        setTimeout(() => this.loadCurrentStatus(), 1000);
      } else {
        this.showError('Error enviando comentario');
      }
    } catch (error) {
      console.error('Error sending comment:', error?.message || error);
      this.showError('Error enviando comentario manualmente');
    } finally {
      this.setLoading(false);
    }
  }

  updateUI(status) {
    // Actualizar estado
    if (status.isActive) {
      this.elements.statusText.textContent = 'Activo';
      this.elements.statusDot.classList.add('active');
      this.elements.toggleText.textContent = 'Desactivar';
      this.elements.toggleBtn.className = 'btn btn-danger';
      this.elements.sendNowBtn.disabled = false;
    } else {
      this.elements.statusText.textContent = 'Inactivo';
      this.elements.statusDot.classList.remove('active');
      this.elements.toggleText.textContent = 'Activar';
      this.elements.toggleBtn.className = 'btn btn-primary';
      this.elements.sendNowBtn.disabled = true;
    }
    
    // Actualizar timer
    if (status.timeRemaining > 0) {
      this.elements.timerDisplay.textContent = this.formatTime(status.timeRemaining);
    } else {
      this.elements.timerDisplay.textContent = status.isActive ? 'Próximamente...' : '--:--:--';
    }
    
    // Actualizar estadísticas
    this.elements.totalComments.textContent = status.totalComments || 0;
    
    // Actualizar tiempo de sesión
    const sessionHours = Math.floor((Date.now() - this.startTime) / (1000 * 60 * 60));
    this.elements.sessionTime.textContent = `${sessionHours}h`;
  }

  startPeriodicUpdates() {
    // Actualizar cada segundo
    this.updateInterval = setInterval(async () => {
      try {
        const status = await this.sendMessage({ action: 'getStatus' });
        if (status) {
          this.updateUI(status);
        }
      } catch (error) {
        // Silencioso para evitar spam en updates periódicas
        console.log('Update error:', error);
      }
    }, 1000);
  }

  async loadSettings() {
    try {
      const result = await chrome.storage.local.get(['minInterval', 'maxInterval']);
      this.elements.minInterval.value = result.minInterval || 15;
      this.elements.maxInterval.value = result.maxInterval || 120;
    } catch (error) {
      console.error('Error cargando configuración:', error);
    }
  }

  showSettings() {
    document.querySelector('.content').style.display = 'none';
    this.elements.settingsPanel.style.display = 'block';
    this.validateIntervals();
  }

  hideSettings() {
    this.elements.settingsPanel.style.display = 'none';
    document.querySelector('.content').style.display = 'block';
  }

  async saveSettings() {
    const minInterval = parseInt(this.elements.minInterval.value);
    const maxInterval = parseInt(this.elements.maxInterval.value);
    
    if (minInterval < 1 || maxInterval < 1 || minInterval > maxInterval) {
      this.showError('Intervalos inválidos');
      return;
    }
    
    try {
      await chrome.storage.local.set({
        minInterval: minInterval,
        maxInterval: maxInterval
      });
      
      // Notificar al background script
      await this.sendMessage({
        action: 'updateSettings',
        settings: { minInterval, maxInterval }
      });
      
      this.hideSettings();
      this.showSuccess('Configuración guardada');
    } catch (error) {
      console.error('Error guardando configuración:', error);
      this.showError('Error guardando configuración');
    }
  }

  validateIntervals() {
    const minVal = parseInt(this.elements.minInterval.value) || 0;
    const maxVal = parseInt(this.elements.maxInterval.value) || 0;
    
    const isValid = minVal >= 1 && maxVal >= 1 && minVal <= maxVal;
    this.elements.saveSettingsBtn.disabled = !isValid;
    
    // Styling visual para validación
    if (!isValid) {
      this.elements.minInterval.style.borderColor = '#ff4444';
      this.elements.maxInterval.style.borderColor = '#ff4444';
    } else {
      this.elements.minInterval.style.borderColor = '#ccc';
      this.elements.maxInterval.style.borderColor = '#ccc';
    }
  }

  setLoading(loading) {
    this.isLoading = loading;
    
    if (loading) {
      // CAMBIO: Evitar mezclar textContent e innerHTML rompiendo el texto del botón
      const loadingIcon = '<span class="loading"></span>';
      const current = this.elements.toggleText.textContent.trim();
      this.elements.toggleText.innerHTML = loadingIcon + current;
    } else {
      // Restaurar texto según estado actual
      const isActive = this.elements.toggleBtn.className.includes('btn-danger');
      this.elements.toggleText.textContent = isActive ? 'Desactivar' : 'Activar';
    }
  }

  formatTime(milliseconds) {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    
    if (hours > 0) {
      return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    } else {
      return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
  }

  showError(message) {
    this.elements.errorMessage.textContent = message;
    this.elements.errorMessage.style.display = 'block';
    this.elements.errorMessage.classList.add('fade-in');
    
    setTimeout(() => {
      this.elements.errorMessage.style.display = 'none';
      this.elements.errorMessage.classList.remove('fade-in');
    }, 4000);
  }

  showSuccess(message) {
    this.elements.successMessage.textContent = message;
    this.elements.successMessage.style.display = 'block';
    this.elements.successMessage.classList.add('fade-in');
    
    setTimeout(() => {
      this.elements.successMessage.style.display = 'none';
      this.elements.successMessage.classList.remove('fade-in');
    }, 3000);
  }

  sendMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          const errMsg = chrome.runtime.lastError?.message || String(chrome.runtime.lastError);
          console.error(`Error enviando mensaje desde popup (extension: ${chrome.runtime.id}):`, errMsg); // CAMBIO: log claro
          reject(new Error(errMsg)); // CAMBIO: normalizar a Error
        } else if (response && response.error) {
          console.error('Error en respuesta del background script:', response.error);
          reject(new Error(response.error));
        } else {
          resolve(response);
        }
      });
    });
  }

  cleanup() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
  }
}

// Inicializar popup cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
  // Guardamos la instancia para permitir cleanup en beforeunload
  window.popup = new TwitchAutoChatPopup();
});

// Cleanup al cerrar popup
window.addEventListener('beforeunload', () => {
  if (window.popup) {
    window.popup.cleanup();
  }
});
