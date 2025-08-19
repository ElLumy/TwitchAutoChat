# 🤖 Twitch Auto Chat Extension

Una extensión de Chrome en **Manifest V3** que automatiza interacciones en Twitch de forma inteligente y natural.

## ✨ Características Principales

### 🎯 **Automatización Inteligente**
- **Timers aleatorios persistentes** (15min-2h configurables)
- **Comentarios aleatorios** desde archivo personalizable
- **Persistencia completa** - sobrevive cierres y reinicios del navegador

### 💬 **Gestión Avanzada del Chat**
- **Auto-detección** de chat de Twitch
- **Manejo automático** de reglas del chat
- **Expansión automática** de chat colapsado
- **Simulación realista** de interacción humana

### 🎬 **Monitoreo del Reproductor**
- **Auto-resume** cuando el stream se pausa
- **Detección de errores** (Error 2000, 3000, etc.)
- **Recarga automática** en caso de errores críticos
- **Monitoreo no intrusivo** que respeta la interacción del usuario

### 🖥️ **Interfaz de Usuario Moderna**
- **Tiempo real** - contador actualizado cada segundo
- **Controles intuitivos** - activar/desactivar, envío manual
- **Configuración flexible** - intervalos personalizables
- **Estadísticas de uso** - comentarios enviados y tiempo activo

## 🚀 Instalación Rápida

1. **Descargar** todos los archivos en una carpeta
2. **Abrir Chrome Extensions**: `chrome://extensions/`
3. **Activar "Modo de desarrollador"** (esquina superior derecha)
4. **Clic en "Cargar extensión sin empaquetar"**
5. **Seleccionar** la carpeta del proyecto
6. **¡Listo!** El icono aparecerá en la barra de herramientas

## 📖 Uso

### Activación Básica
1. **Navega** a cualquier canal de Twitch en vivo
2. **Clic** en el icono de la extensión
3. **Presiona "Activar"** para iniciar la automatización
4. **¡Automático!** - la extensión enviará comentarios en intervalos aleatorios

### Personalización de Comentarios
Edita el archivo `comments.json` para personalizar los mensajes:

```json
{
  "comments": [
    "¡Excelente stream! 🎮",
    "Tu comentario personalizado aquí",
    "¡Usa emojis para más naturalidad! 😄🔥"
  ]
}
```

### Configuración de Intervalos
- **Mínimo**: 1-300 minutos
- **Máximo**: 1-300 minutos  
- **Por defecto**: 15-120 minutos

## 🛡️ Características de Seguridad

### ✅ **Totalmente Local**
- Sin conexiones a servidores externos
- Datos almacenados localmente en Chrome
- Código fuente abierto y auditable

### ✅ **Comportamiento Natural**
- Delays aleatorios entre acciones
- Simulación realista de interacciones
- Respeto a las limitaciones de Twitch

### ✅ **No Intrusivo**
- No interfiere con la navegación normal
- Detección inteligente de páginas relevantes
- Limpieza automática al cambiar de stream

## 🔧 Arquitectura Técnica

### **Manifest V3 Compliant**
- Service Worker moderno
- Content Scripts seguros
- Almacenamiento local persistente

### **Componentes Principales**
- `background.js` - Service Worker principal
- `content.js` - Interacción con Twitch DOM
- `popup.html/js` - Interfaz de usuario
- `comments.json` - Base de datos de comentarios

### **Técnicas Avanzadas**
- MutationObserver para elementos dinámicos
- Chrome Alarms API para persistencia
- Selectores múltiples resilientes a cambios
- Manejo robusto de errores

## 📊 Estado del Proyecto

### ✅ **Funcionalidades Implementadas**
- [x] Timers persistentes aleatorios
- [x] Inyección inteligente en chat
- [x] Monitoreo del reproductor
- [x] Interfaz de usuario completa
- [x] Manejo de errores robusto
- [x] Documentación técnica detallada

### 🔮 **Posibles Mejoras Futuras**
- [ ] Soporte para múltiples cuentas
- [ ] Análisis de sentimiento para comentarios
- [ ] Integración con API de Twitch
- [ ] Estadísticas avanzadas de uso

## 📋 Requisitos del Sistema

- **Navegador**: Google Chrome 88+
- **Permisos**: 
  - `storage` - Almacenamiento local
  - `tabs` - Acceso a pestañas activas
  - `activeTab` - Interacción con pestaña actual
  - `scripting` - Inyección de scripts
- **URLs**: `https://www.twitch.tv/*`

## 🚨 Advertencias Importantes

### ⚠️ **Uso Responsable**
- Esta extensión es para **uso personal y educativo**
- Respeta siempre los **Términos de Servicio de Twitch**
- Usa intervalos razonables para evitar detección como spam
- **No abuses** del sistema de chat de Twitch

### ⚠️ **Mantenimiento**
- Twitch actualiza su interfaz regularmente
- Los selectores CSS pueden requerir actualizaciones
- Mantén la extensión actualizada para mejor funcionamiento

## 🛠️ Soporte y Desarrollo

### **Debugging**
- Console del Background: `chrome://extensions/` → Inspeccionar vistas
- Console del Content: F12 en Twitch → Console
- Storage: DevTools → Application → Extension Storage

### **Logs Importantes**
- `🚀 Twitch Auto Chat` - Inicio del content script
- `⏰ Timer activado` - Envío programado de comentario
- `✅ Comentario enviado` - Envío exitoso
- `❌ Error detectado` - Problemas del reproductor

## 📄 Licencia y Créditos

Desarrollado como proyecto educativo para demostrar:
- Técnicas avanzadas de Chrome Extensions
- Interacción con aplicaciones React complejas
- Automatización web responsable
- Arquitectura de software modular

---

**© 2024 - Twitch Auto Chat Extension**  
*Proyecto educativo sobre automatización web responsable*
