# Documentación Técnica - Twitch Auto Chat Extension

## Tabla de Contenidos

1. [Análisis Técnico de Twitch](#1-análisis-técnico-de-twitch)
2. [Arquitectura de la Extensión](#2-arquitectura-de-la-extensión)
3. [Implementación Detallada](#3-implementación-detallada)
4. [Instalación y Configuración](#4-instalación-y-configuración)
5. [Troubleshooting](#5-troubleshooting)

---

## 1. Análisis Técnico de Twitch

### 1.1 Chat de Twitch

**Implementación en el DOM:**
- Twitch utiliza **React** para renderizar dinámicamente el chat
- El input del chat es un elemento `<textarea>` con atributos específicos
- La estructura puede cambiar con actualizaciones, por eso usamos múltiples selectores

**Selectores Identificados:**
```javascript
const chatInputSelectors = [
  'textarea[data-a-target="chat-input"]',
  '.chat-input textarea',
  '.chat-wysiwyg-input__editor textarea'
];
```

**Eventos Necesarios para Simular Envío:**
1. **Establecer valor:** `chatInput.value = mensaje`
2. **Disparar evento input:** `input.dispatchEvent(new Event('input', { bubbles: true }))`
3. **Simular Enter:** `KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 })`

**Modal de Reglas del Chat:**
- Aparece al ingresar por primera vez a un canal
- Selector: `button[data-a-target="chat-rules-ok-button"]`
- Se acepta automáticamente con `button.click()`

**Problemas Comunes y Soluciones:**
- **Chat colapsado:** Detectamos y expandimos automáticamente
- **Chat no cargado:** Implementamos esperas y reintentos
- **Detección de spam:** Usamos intervalos aleatorios (15min-2h por defecto)
- **Cambios en DOM:** Múltiples selectores resilientes

### 1.2 Reproductor de Twitch

**Botón Play/Pause:**
```javascript
const playPauseSelectors = [
  'button[data-a-target="player-play-pause-button"]',
  '.player-controls button[aria-label*="Play"]',
  '.player-controls button[aria-label*="Pause"]'
];
```

**Detección del Estado Pausado:**
- **Atributo aria-label:** Contiene "Play" cuando está pausado
- **Clases CSS:** `player-play` indica estado pausado
- **Elementos internos:** `[data-a-target="player-play-button"]`

**Lógica de Auto-Resume:**
1. Verificación cada 10 segundos
2. Detección de estado pausado
3. Click automático con delay aleatorio (1-4 segundos)
4. Prevención de interferencia con interacción del usuario

### 1.3 Errores Comunes del Reproductor

**Error 2000 - Network Error:**
- Causa: Problemas de conexión, bloqueadores de anuncios
- Detección: Buscar "Error #2000" en overlay del reproductor
- Acción: Recarga automática tras múltiples intentos fallidos

**Error 3000 - Media Decode Error:**
- Causa: Problemas de decodificación, aceleración hardware
- Detección: Buscar "Error #3000" o "Media decode error"
- Acción: Recarga automática inmediata

**Otros Errores Detectados:**
- "Playback error"
- "Network error"
- "Timeout"
- "Unavailable"

**Estrategia de Detección:**
```javascript
const observer = new MutationObserver((mutations) => {
  // Observa cambios en el overlay del reproductor
  // Busca mensajes de error específicos
  // Implementa contador de errores antes de recargar
});
```

### 1.4 Técnicas de Inyección e Interacción

**Content Scripts en Manifest V3:**
- Inyección automática en `https://www.twitch.tv/*`
- Ejecución en `document_end` para acceso completo al DOM
- Comunicación con background script via `chrome.runtime.sendMessage`

**MutationObserver para Elementos Dinámicos:**
```javascript
// Observer para chat
const chatObserver = new MutationObserver(() => {
  // Detecta reglas del chat
  // Monitorea cambios en la estructura
});

// Observer para reproductor
const playerObserver = new MutationObserver(() => {
  // Detecta errores
  // Monitorea estado de reproducción
});
```

**Manejo de Frameworks Dinámicos:**
- **Selectores múltiples:** Resistencia a cambios en clases CSS
- **Reinicialización automática:** Al cambiar de stream
- **Esperas adaptativas:** Para elementos que cargan asincrónicamente

**Mejores Prácticas de Interacción:**
- Usar `HTMLElement.value` + `dispatchEvent()` en lugar de `innerHTML`
- Simular eventos reales (`bubbles: true`)
- Delays aleatorios para simular comportamiento humano
- Encapsulación para evitar conflictos con JS nativo

### 1.5 Persistencia y Estado

**Detección de Cambios de Stream:**
- Monitoreo de cambios en `window.location.href`
- Observer en elementos que indican canal actual
- Reinicialización de observers al cambiar de stream

**Garantía de Persistencia:**
- `chrome.storage.local` para datos críticos
- `chrome.alarms` para timers que sobreviven cierres del navegador
- Restauración automática de estado al reiniciar

---

## 2. Arquitectura de la Extensión

### 2.1 Estructura General

```
twitch-auto-chat/
├── manifest.json          # Configuración MV3
├── background.js          # Service Worker principal
├── content.js            # Script inyectado en Twitch
├── popup.html           # Interfaz de usuario
├── popup.js            # Lógica de la interfaz
├── comments.json       # Lista de comentarios
└── DOCUMENTACION_TECNICA.md
```

### 2.2 Flujo de Comunicación

```
Popup (UI) ←→ Background (Service Worker) ←→ Content Script (Twitch)
     ↑                    ↓
chrome.storage     chrome.alarms
```

### 2.3 Componentes Principales

**Background Service Worker:**
- Control de timers persistentes
- Gestión de almacenamiento
- Orquestación de la lógica principal
- Comunicación entre componentes

**Content Script:**
- Interacción directa con DOM de Twitch
- Envío de mensajes al chat
- Monitoreo del reproductor
- Detección y manejo de errores

**Popup Interface:**
- Estado en tiempo real
- Controles manuales
- Configuración de intervalos
- Estadísticas de uso

---

## 3. Implementación Detallada

### 3.1 Timers Aleatorios Persistentes

**Implementación:**
```javascript
async scheduleNextComment() {
  const minMinutes = 15; // Configurable
  const maxMinutes = 120; // Configurable
  
  const randomMinutes = Math.floor(
    Math.random() * (maxMinutes - minMinutes + 1)
  ) + minMinutes;
  
  const nextTime = Date.now() + (randomMinutes * 60 * 1000);
  
  // Chrome Alarm API para persistencia
  await chrome.alarms.create('twitchAutoChat', { when: nextTime });
  
  // Guardar para restauración
  await chrome.storage.local.set({ nextCommentTime: nextTime });
}
```

**Persistencia Garantizada:**
- Los alarms sobreviven cierres del navegador
- Restauración automática al reiniciar
- Manejo de timers expirados durante inactividad

### 3.2 Inyección Inteligente en el Chat

**Proceso Completo:**
1. **Validación:** Verificar que es página de canal live
2. **Espera:** Aguardar carga completa del chat
3. **Selección:** Obtener comentario aleatorio de `comments.json`
4. **Inyección:** Simular interacción humana realista
5. **Confirmación:** Verificar envío exitoso

**Código de Envío:**
```javascript
async sendChatMessage() {
  const comment = await this.getRandomComment();
  const chatInput = this.findElement(this.selectors.chatInput);
  
  if (!chatInput || chatInput.disabled) {
    throw new Error('Chat no disponible');
  }
  
  // Simular interacción humana
  chatInput.focus();
  chatInput.value = comment;
  
  // Eventos necesarios para React
  chatInput.dispatchEvent(new Event('input', { bubbles: true }));
  
  // Delay realista antes del Enter
  await this.sleep(Math.random() * 1000 + 500);
  
  const enterEvent = new KeyboardEvent('keydown', {
    key: 'Enter', keyCode: 13, bubbles: true
  });
  chatInput.dispatchEvent(enterEvent);
}
```

### 3.3 Monitoreo Inteligente del Reproductor

**Estrategias Implementadas:**

1. **Detección de Pausa:**
   - Verificación periódica cada 10 segundos
   - Múltiples métodos de detección de estado
   - Auto-resume con delays aleatorios

2. **Manejo de Errores:**
   - Detection por MutationObserver
   - Contador de errores antes de recarga
   - Diferentes estrategias por tipo de error

3. **Prevención de Interferencia:**
   - Delays aleatorios en acciones
   - Verificación de estado antes de actuar
   - Respeto a interacciones del usuario

### 3.4 Interfaz de Usuario Avanzada

**Características del Popup:**
- **Tiempo Real:** Contador actualizado cada segundo
- **Estados Visuales:** Indicadores dinámicos de estado
- **Controles Intuitivos:** Toggle, envío manual, configuración
- **Feedback Inmediato:** Mensajes de éxito/error
- **Persistencia:** Configuración guardada automáticamente

**Comunicación Bidireccional:**
```javascript
// Popup → Background
const response = await chrome.runtime.sendMessage({
  action: 'toggleActive'
});

// Background → Content Script
await chrome.tabs.sendMessage(tabId, {
  action: 'sendComment'
});
```

---

## 4. Instalación y Configuración

### 4.1 Instalación

1. **Descargar archivos** en una carpeta
2. **Abrir Chrome Extensions:** `chrome://extensions/`
3. **Activar modo desarrollador**
4. **"Cargar extensión sin empaquetar"**
5. **Seleccionar la carpeta** del proyecto

### 4.2 Configuración Inicial

1. **Navegar a Twitch:** Ir a cualquier canal en vivo
2. **Abrir popup:** Click en icono de la extensión
3. **Activar:** Presionar botón "Activar"
4. **Configurar intervalos:** Ajustar tiempos según preferencias

### 4.3 Personalización de Comentarios

Editar `comments.json`:
```json
{
  "comments": [
    "Tu comentario personalizado 1",
    "Tu comentario personalizado 2",
    "¡Usa emojis! 🎮😄🔥"
  ]
}
```

---

## 5. Troubleshooting

### 5.1 Problemas Comunes

**La extensión no envía comentarios:**
- Verificar que estás en una página de canal live
- Comprobar que el chat no esté deshabilitado
- Revisar console para errores
- Reiniciar la extensión

**El timer no persiste:**
- Verificar permisos de storage
- Comprobar que chrome.alarms funciona
- Revisar configuración de intervalos

**Errores de inyección:**
- Twitch pudo haber cambiado su estructura
- Actualizar selectores en `content.js`
- Verificar que React detecta los eventos

### 5.2 Logs y Debugging

**Console del Background:**
- `chrome://extensions/` → Detalles → "Inspeccionar vistas"
- Logs del service worker

**Console del Content Script:**
- F12 en página de Twitch
- Logs prefijados con "🚀 Twitch Auto Chat"

**Storage Inspection:**
- DevTools → Application → Storage → Extension Storage

### 5.3 Actualizaciones y Mantenimiento

**Actualizar selectores:** Si Twitch cambia su estructura
**Añadir comentarios:** Editar `comments.json`
**Ajustar timings:** Modificar intervalos por defecto
**Mejorar detección:** Añadir nuevos selectores resilientes

---

## Notas Importantes

⚠️ **Cumplimiento:** Esta extensión está diseñada para uso personal y educativo. Respeta siempre los términos de servicio de Twitch.

🔧 **Mantenimiento:** Twitch actualiza frecuentemente su interfaz. Los selectores pueden requerir actualizaciones periódicas.

🛡️ **Seguridad:** Todo el código es local y no envía datos a servidores externos. Los comentarios se almacenan localmente.

📊 **Performance:** La extensión está optimizada para minimizar el impacto en el rendimiento del navegador.
