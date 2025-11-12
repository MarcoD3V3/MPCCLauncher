const { contextBridge, ipcRenderer } = require('electron');

// Exponer API segura al renderer
contextBridge.exposeInMainWorld('electronAPI', {
  // Configuración
  loadConfig: () => ipcRenderer.invoke('load-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),
  
  // Versiones de Minecraft
  getInstalledVersions: () => ipcRenderer.invoke('get-installed-versions'),
  installMinecraftVersion: (options) => ipcRenderer.invoke('install-minecraft-version', options),
  getModsDirectory: (versionId) => ipcRenderer.invoke('get-mods-directory', versionId),
  getAppDataDirectory: () => ipcRenderer.invoke('get-app-data-directory'),
  
  // Diálogos
  selectFile: (options) => ipcRenderer.invoke('select-file', options),
  selectDirectory: (options) => ipcRenderer.invoke('select-directory', options),
  saveFile: (options) => ipcRenderer.invoke('save-file', options),
  showMessageBox: (options) => ipcRenderer.invoke('show-message-box', options),
  
  // Minecraft
  launchMinecraft: (options) => ipcRenderer.invoke('launch-minecraft', options),
  checkProcess: (pid) => ipcRenderer.invoke('check-process', pid),
  
  // Sistema
  getSystemInfo: () => ipcRenderer.invoke('get-system-info'),
  
  // Sistema de archivos
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  writeFile: (filePath, data) => ipcRenderer.invoke('write-file', filePath, data),
  readDirectory: (dirPath) => ipcRenderer.invoke('read-directory', dirPath),
  copyFile: (src, dest) => ipcRenderer.invoke('copy-file', src, dest),
  copyDirectory: (src, dest) => ipcRenderer.invoke('copy-directory', src, dest),
  deleteFile: (filePath) => ipcRenderer.invoke('delete-file', filePath),
  createDirectory: (dirPath) => ipcRenderer.invoke('create-directory', dirPath),
  extractZip: (zipPath, destPath) => ipcRenderer.invoke('extract-zip', zipPath, destPath),
  downloadFile: (url, destPath) => ipcRenderer.invoke('download-file', url, destPath),
  listFiles: (dirPath, extension) => ipcRenderer.invoke('list-files', dirPath, extension),
  openFolder: (dirPath) => ipcRenderer.invoke('open-folder', dirPath),
  
  // Eventos de descarga e instalación
  on: (channel, callback) => {
    const validChannels = ['download-started', 'download-progress', 'download-complete', 'download-error', 'install-progress'];
    if (validChannels.includes(channel)) {
      ipcRenderer.on(channel, (event, ...args) => callback(event, ...args));
    }
  },
  removeListener: (channel, callback) => {
    ipcRenderer.removeListener(channel, callback);
  },
  
  // Discord OAuth
  discordLogin: () => ipcRenderer.invoke('discord-login'),
  discordLogout: () => ipcRenderer.invoke('discord-logout'),
  getDiscordUser: () => ipcRenderer.invoke('get-discord-user'),
  
  // Aplicación
  relaunchApp: () => ipcRenderer.invoke('relaunch-app'),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  resetApp: () => ipcRenderer.invoke('reset-app'),
  isDevMode: () => ipcRenderer.invoke('is-dev-mode'),
  
        // Validación de token
        validateToken: (token) => ipcRenderer.invoke('validate-token', token),
        checkTokenStatus: () => ipcRenderer.invoke('check-token-status'),
        setTokenServerUrl: (url) => ipcRenderer.invoke('set-token-server-url', url),
        getTokenServerUrl: () => ipcRenderer.invoke('get-token-server-url'),
        
        // Autenticación
        login: (username, password) => ipcRenderer.invoke('login', username, password),
        getAuthToken: () => ipcRenderer.invoke('get-auth-token'),
        logout: () => ipcRenderer.invoke('logout'),
        
        // Alertas
        getAlerts: () => ipcRenderer.invoke('get-alerts'),
        markAlertRead: (alertId) => ipcRenderer.invoke('mark-alert-read', alertId),
        saveMaintenanceStatus: (maintenanceData) => ipcRenderer.invoke('save-maintenance-status', maintenanceData),
        getMaintenanceStatus: () => ipcRenderer.invoke('get-maintenance-status'),
        clearMaintenanceStatus: () => ipcRenderer.invoke('clear-maintenance-status'),

        // Eventos de token
        onTokenStatus: (callback) => {
            ipcRenderer.on('token-status', (event, ...args) => callback(...args));
        },
        removeTokenStatusListener: (callback) => {
            ipcRenderer.removeListener('token-status', callback);
        }
});

