// Estado global
let config = {};
let currentTheme = 'dark';
let gameProcess = null;
let versionFixed = '1.20.1-forge';
let actualVersionId = null; // ID real de la versión instalada (ej: "1.20.1-forge-40.2.0")
let isVersionInstalled = false; // Rastrear si la versión actual está instalada
let installationProgress = 0; // Progreso de instalación (0-100)
let installationTimeRemaining = 0; // Tiempo restante en segundos
let installationInterval = null; // Intervalo para actualizar progreso
let isInstalling = false; // Rastrear si hay una instalación en progreso
let installingVersionId = null; // ID de la versión que se está instalando
let alertsPollingInterval = null; // Intervalo para consultar alertas
let displayedAlerts = new Set(); // IDs de alertas ya mostradas
let availableVersions = {
    '1.20.1-forge': {
        id: '1.20.1-forge',
        display: '1.20.1 Forge',
        folderName: 'minecraft_launcher_1.20.1-forge',
        isDatapack: false,
        datapackName: null,
        mods: []
    },
    '1.12.2-forge': {
        id: '1.12.2-forge',
        display: '1.12.2 Forge',
        folderName: 'minecraft_launcher_1.12.2-forge',
        isDatapack: false,
        datapackName: null,
        mods: []
    },
    '1.20.1-forge-datapack': {
        id: '1.20.1-forge-datapack',
        display: '1.20.1 Forge - Pi Polla con Cebolla',
        folderName: 'pi polla con cebolla',
        isDatapack: true,
        datapackName: 'pi polla con cebolla',
        mods: []
    },
    '1.20.1-forge-mipolla-con-cebolla': {
        id: '1.20.1-forge-mipolla-con-cebolla',
        display: '1.20.1 Forge - Mi Polla con Cebolla2',
        folderName: 'mi polla con cebolla2',
        isDatapack: true,
        datapackName: 'mipolla con cebolla',
        mods: []
    }
};

// Cache de directorios de mods por versión
let modsDirectoryCache = {};

// Función para obtener el directorio de mods de una versión
async function getModsDirectory(versionId) {
    // Verificar cache primero
    if (modsDirectoryCache[versionId]) {
        return modsDirectoryCache[versionId];
    }
    
    // Obtener desde main.js usando la misma lógica que Python
    const result = await window.electronAPI.getModsDirectory(versionId);
    if (result.success) {
        modsDirectoryCache[versionId] = result.modsDir;
        return result.modsDir;
    }
    
    // Fallback: construir desde AppData (no usar rutas relativas)
    const appDataPath = await window.electronAPI.getAppDataDirectory();
    if (appDataPath && appDataPath.success) {
        const fallback = `${appDataPath.path}/minecraft_launcher/mods`;
        modsDirectoryCache[versionId] = fallback;
        return fallback;
    }
    
    // Último fallback
    const lastFallback = './minecraft_launcher/mods';
    modsDirectoryCache[versionId] = lastFallback;
    return lastFallback;
}

// Función para obtener el directorio de resourcepacks de una versión
async function getResourcePacksDirectory(versionId) {
    // Obtener el directorio de mods y construir la ruta de resourcepacks desde ahí
    const modsDir = await getModsDirectory(versionId);
    // El directorio de resourcepacks está al mismo nivel que mods
    const minecraftDir = modsDir.replace(/[\\/]mods$/, '');
    return `${minecraftDir}/resourcepacks`;
}

// Función para mostrar modal de confirmación personalizado
function showConfirmModal(message) {
    return new Promise((resolve) => {
        const modal = document.getElementById('confirm-modal');
        const modalText = document.getElementById('confirm-modal-text');
        const yesBtn = document.getElementById('confirm-yes');
        const noBtn = document.getElementById('confirm-no');
        
        modalText.textContent = message;
        modal.classList.add('show');
        
        const handleYes = () => {
            modal.classList.remove('show');
            yesBtn.removeEventListener('click', handleYes);
            noBtn.removeEventListener('click', handleNo);
            resolve(true);
        };
        
        const handleNo = () => {
            modal.classList.remove('show');
            yesBtn.removeEventListener('click', handleYes);
            noBtn.removeEventListener('click', handleNo);
            resolve(false);
        };
        
        yesBtn.addEventListener('click', handleYes);
        noBtn.addEventListener('click', handleNo);
        
        // Cerrar al hacer clic fuera del modal
        const handleBackdrop = (e) => {
            if (e.target === modal) {
                modal.classList.remove('show');
                modal.removeEventListener('click', handleBackdrop);
                yesBtn.removeEventListener('click', handleYes);
                noBtn.removeEventListener('click', handleNo);
                resolve(false);
            }
        };
        modal.addEventListener('click', handleBackdrop);
    });
}

// Funciones para notificación de descarga
function showDownloadNotification(fileName) {
    const notification = document.getElementById('download-notification');
    const filenameEl = document.getElementById('download-filename');
    const progressBar = document.getElementById('download-progress-bar');
    const progressText = document.getElementById('download-progress-text');
    
    filenameEl.textContent = fileName;
    progressBar.style.width = '0%';
    progressText.textContent = '0%';
    notification.classList.add('show');
    
    // Event listener para cerrar
    const closeBtn = document.getElementById('download-notification-close');
    closeBtn.onclick = () => hideDownloadNotification();
}

function updateDownloadProgress(percent) {
    const progressBar = document.getElementById('download-progress-bar');
    const progressText = document.getElementById('download-progress-text');
    
    progressBar.style.width = `${percent}%`;
    progressText.textContent = `${Math.round(percent)}%`;
}

function hideDownloadNotification() {
    const notification = document.getElementById('download-notification');
    notification.classList.remove('show');
}

// Funciones para alert de error
function showErrorAlert(message) {
    const alert = document.getElementById('error-alert');
    const messageEl = document.getElementById('error-alert-message');
    const closeBtn = document.getElementById('error-alert-close');
    
    // Limpiar timeout anterior si existe
    if (alert._timeout) {
        clearTimeout(alert._timeout);
    }
    
    messageEl.textContent = message;
    alert.classList.add('show');
    
    // Event listener para cerrar
    closeBtn.onclick = () => hideErrorAlert();
    
    // Auto-ocultar después de 5 segundos
    alert._timeout = setTimeout(() => {
        hideErrorAlert();
    }, 5000);
}

function hideErrorAlert() {
    const alert = document.getElementById('error-alert');
    if (alert._timeout) {
        clearTimeout(alert._timeout);
        alert._timeout = null;
    }
    alert.classList.remove('show');
}

// Función para mostrar modal de editar perfil
function showEditProfileModal(profileName, currentUsername) {
    return new Promise((resolve) => {
        const modal = document.getElementById('edit-profile-modal');
        const usernameInput = document.getElementById('edit-profile-username-input');
        const submitBtn = document.getElementById('edit-profile-submit');
        const cancelBtn = document.getElementById('edit-profile-cancel');
        
        // Prellenar con el valor actual
        usernameInput.value = currentUsername || '';
        modal.classList.add('show');
        usernameInput.focus();
        usernameInput.select(); // Seleccionar todo el texto para facilitar edición
        
        const handleSubmit = () => {
            const username = usernameInput.value.trim();
            
            if (!username) {
                showErrorAlert('El nombre de usuario es requerido');
                return;
            }
            
            modal.classList.remove('show');
            submitBtn.removeEventListener('click', handleSubmit);
            cancelBtn.removeEventListener('click', handleCancel);
            usernameInput.removeEventListener('keypress', handleKeyPress);
            modal.removeEventListener('click', handleBackdrop);
            resolve(username);
        };
        
        const handleCancel = () => {
            modal.classList.remove('show');
            submitBtn.removeEventListener('click', handleSubmit);
            cancelBtn.removeEventListener('click', handleCancel);
            usernameInput.removeEventListener('keypress', handleKeyPress);
            modal.removeEventListener('click', handleBackdrop);
            resolve(null);
        };
        
        const handleKeyPress = (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
            } else if (e.key === 'Escape') {
                handleCancel();
            }
        };
        
        const handleBackdrop = (e) => {
            if (e.target === modal) {
                handleCancel();
            }
        };
        
        submitBtn.addEventListener('click', handleSubmit);
        cancelBtn.addEventListener('click', handleCancel);
        usernameInput.addEventListener('keypress', handleKeyPress);
        modal.addEventListener('click', handleBackdrop);
    });
}

// Función para mostrar modal de añadir perfil
function showAddProfileModal() {
    return new Promise((resolve) => {
        const modal = document.getElementById('add-profile-modal');
        const nameInput = document.getElementById('profile-name-input');
        const usernameInput = document.getElementById('profile-username-input');
        const submitBtn = document.getElementById('profile-submit');
        const cancelBtn = document.getElementById('profile-cancel');
        
        // Limpiar inputs
        nameInput.value = '';
        usernameInput.value = config.username || 'Player';
        modal.classList.add('show');
        nameInput.focus();
        
        const handleSubmit = () => {
            const name = nameInput.value.trim();
            const username = usernameInput.value.trim();
            
            if (!name) {
                showErrorAlert('El nombre del perfil es requerido');
                return;
            }
            
            if (!username) {
                showErrorAlert('El nombre de usuario es requerido');
                return;
            }
            
            // Verificar que no exista ya
            if (config.profiles && config.profiles[name]) {
                showErrorAlert('Ya existe un perfil con ese nombre');
                return;
            }
            
            modal.classList.remove('show');
            submitBtn.removeEventListener('click', handleSubmit);
            cancelBtn.removeEventListener('click', handleCancel);
            nameInput.removeEventListener('keypress', handleKeyPress);
            usernameInput.removeEventListener('keypress', handleKeyPress);
            modal.removeEventListener('click', handleBackdrop);
            resolve({ name, username });
        };
        
        const handleCancel = () => {
            modal.classList.remove('show');
            submitBtn.removeEventListener('click', handleSubmit);
            cancelBtn.removeEventListener('click', handleCancel);
            nameInput.removeEventListener('keypress', handleKeyPress);
            usernameInput.removeEventListener('keypress', handleKeyPress);
            modal.removeEventListener('click', handleBackdrop);
            resolve(null);
        };
        
        const handleKeyPress = (e) => {
            if (e.key === 'Enter' && e.target === nameInput) {
                e.preventDefault();
                usernameInput.focus();
            } else if (e.key === 'Enter' && e.target === usernameInput) {
                e.preventDefault();
                handleSubmit();
            } else if (e.key === 'Escape') {
                handleCancel();
            }
        };
        
        const handleBackdrop = (e) => {
            if (e.target === modal) {
                handleCancel();
            }
        };
        
        submitBtn.addEventListener('click', handleSubmit);
        cancelBtn.addEventListener('click', handleCancel);
        nameInput.addEventListener('keypress', handleKeyPress);
        usernameInput.addEventListener('keypress', handleKeyPress);
        modal.addEventListener('click', handleBackdrop);
    });
}

// Función para mostrar modal de URL
function showURLModal() {
    return new Promise((resolve) => {
        const modal = document.getElementById('url-modal');
        const urlInput = document.getElementById('url-input');
        const submitBtn = document.getElementById('url-submit');
        const cancelBtn = document.getElementById('url-cancel');
        
        urlInput.value = '';
        modal.classList.add('show');
        urlInput.focus();
        
        const handleSubmit = () => {
            const url = urlInput.value.trim();
            modal.classList.remove('show');
            submitBtn.removeEventListener('click', handleSubmit);
            cancelBtn.removeEventListener('click', handleCancel);
            urlInput.removeEventListener('keypress', handleKeyPress);
            modal.removeEventListener('click', handleBackdrop);
            resolve(url || null);
        };
        
        const handleCancel = () => {
            modal.classList.remove('show');
            submitBtn.removeEventListener('click', handleSubmit);
            cancelBtn.removeEventListener('click', handleCancel);
            urlInput.removeEventListener('keypress', handleKeyPress);
            modal.removeEventListener('click', handleBackdrop);
            resolve(null);
        };
        
        const handleKeyPress = (e) => {
            if (e.key === 'Enter') {
                handleSubmit();
            } else if (e.key === 'Escape') {
                handleCancel();
            }
        };
        
        const handleBackdrop = (e) => {
            if (e.target === modal) {
                handleCancel();
            }
        };
        
        submitBtn.addEventListener('click', handleSubmit);
        cancelBtn.addEventListener('click', handleCancel);
        urlInput.addEventListener('keypress', handleKeyPress);
        modal.addEventListener('click', handleBackdrop);
    });
}

// Track de tabs cargados para lazy loading
const loadedTabs = new Set();

// Estado de token y autenticación
let isTokenValidated = false;
let isAuthenticated = false;

// Inicialización optimizada
document.addEventListener('DOMContentLoaded', async () => {
    // Verificar si estamos en modo desarrollo y mostrar botón de reset
    try {
        const isDev = await window.electronAPI.isDevMode();
        const devResetButton = document.getElementById('dev-reset-button');
        if (devResetButton && isDev) {
            devResetButton.style.display = 'flex';
        }
    } catch (error) {
        console.error('Error al verificar modo desarrollo:', error);
    }
    
    // Verificar autenticación primero
    await checkAuth();
    
    // Verificar si hay mantenimiento guardado al iniciar (ANTES de cualquier otra cosa)
    const maintenanceStatus = await window.electronAPI.getMaintenanceStatus();
    if (maintenanceStatus.success && maintenanceStatus.maintenance) {
        // Restaurar estado de mantenimiento
        const maintenanceAlert = {
            id: maintenanceStatus.maintenance.alertId,
            title: maintenanceStatus.maintenance.title,
            message: maintenanceStatus.maintenance.message,
            category: 'maintenance',
            metadata: maintenanceStatus.maintenance.metadata,
            createdAt: maintenanceStatus.maintenance.createdAt
        };
        activeMaintenanceAlert = maintenanceAlert;
        showMaintenanceOverlay(maintenanceAlert);
    }
    
    // Si está autenticado, verificar estado del token
    if (isAuthenticated) {
        await checkTokenStatus();
        // El polling de alertas ya se inicia en checkAuth()
    }
    
    // Cargar configuración primero (crítico)
    await loadConfiguration();
    applyConfiguration();
    
    // Setup listeners básicos
    setupEventListeners();
    
    // Escuchar eventos de token desde main.js
    window.electronAPI.onTokenStatus((event, status) => {
        if (status.validated) {
            isTokenValidated = true;
            hideTokenModal();
            hideTokenOverlay();
        } else {
            isTokenValidated = false;
            showTokenModal();
            showTokenOverlay();
        }
    });
    
    // Escuchar eventos de progreso de instalación
    window.electronAPI.on('install-progress', (event, progressData) => {
        console.log('Progreso de instalación:', progressData);
        
        // Asegurar que los iconos estén deshabilitados durante la instalación
        if (isInstalling) {
            updateVersionIconsState();
        }
        
        if (progressData.progress !== undefined) {
            installationProgress = progressData.progress;
            // Actualizar tiempo restante estimado (aproximación)
            if (progressData.progress < 100) {
                const remaining = 100 - progressData.progress;
                installationTimeRemaining = Math.max(0, Math.floor((remaining / progressData.progress) * 60));
            } else {
                installationTimeRemaining = 0;
            }
            updateInstallationProgress(installationProgress, installationTimeRemaining);
        }
        if (progressData.message) {
            updateStatus(progressData.message, 'orange');
        }
    });
    
    // Marcar versión inicial como activa
    const initialVersionIcon = document.getElementById('version-1.20.1');
    if (initialVersionIcon) {
        initialVersionIcon.classList.add('active');
    }
    
    // Cargar solo la pestaña activa inicialmente (lazy loading)
    const activeTabButton = document.querySelector('.tab-button.active');
    if (activeTabButton) {
        const tabName = activeTabButton.getAttribute('data-tab');
        loadTabContent(tabName);
    }
    
    // Cargar el resto de forma diferida
    requestAnimationFrame(async () => {
        await checkInstalledVersion();
        console.log('Versión inicial verificada. ID real:', actualVersionId);
        updatePlayButtonState();
        startPlaytimeTracking();
        
        // Verificar auto-backup de forma diferida
        if (config.auto_backup_enabled) {
            setTimeout(() => checkAutoBackup(), 1000);
        }
    });
});

// Función mantenida por compatibilidad pero ahora usa lazy loading
async function loadTabsContent() {
    // Ya no carga todo al inicio, usa loadTabContent() cuando se cambia de tab
}

// Cargar configuración
async function loadConfiguration() {
    try {
        config = await window.electronAPI.loadConfig();
        
        // Inicializar valores por defecto si no existen (sin crear perfil default)
        if (!config.profiles) {
            config.profiles = {};
        }
        // No establecer current_profile automáticamente si no hay perfiles
        if (!config.servers) {
            config.servers = [];
        }
        
        currentTheme = config.theme || 'dark';
        applyTheme(currentTheme);
        
        // Restaurar gameProcess si existe y verificar si sigue corriendo
        if (config.game_process) {
            gameProcess = config.game_process;
            // Verificar si el proceso sigue corriendo
            try {
                const result = await window.electronAPI.checkProcess(gameProcess);
                if (!result.running) {
                    // El proceso ya terminó, limpiar
                    gameProcess = null;
                    config.game_process = null;
                    config.session_start = null;
                    await saveConfiguration();
                } else {
                    // El proceso sigue corriendo, deshabilitar el botón
                    console.log('Minecraft sigue corriendo (PID:', gameProcess + ')');
                }
            } catch (error) {
                console.error('Error al verificar proceso:', error);
                // Si hay error, asumir que terminó
                gameProcess = null;
                config.game_process = null;
                config.session_start = null;
                await saveConfiguration();
            }
        }
        
        // Actualizar avatar del perfil
        updateProfileAvatar();
        
        // Verificar estado de Discord
        await checkDiscordLogin();
        
        // Inicializar chat si hay token de autenticación
        // Esperar un poco más para asegurar que todo esté cargado
        if (config.authToken) {
            console.log('Token encontrado en configuración, inicializando chat...');
            setTimeout(() => {
                initializeChat();
            }, 2000);
        } else {
            console.log('No se encontró token en configuración');
        }
    } catch (error) {
        console.error('Error al cargar configuración:', error);
        config = getDefaultConfig();
        updateProfileAvatar();
        await checkDiscordLogin();
    }
}

function getDefaultConfig() {
    return {
        username: 'Player',
        ram: 2.0,
        resolution: { width: 854, height: 480 },
        fullscreen: false,
        java_path: '',
        total_playtime: 0,
        last_session: null,
        session_start: null,
        profiles: {}, // Sin perfil por defecto
        current_profile: null, // Sin perfil seleccionado
        servers: [],
        theme: 'dark',
        game_process: null,
        session_history: [],
        auto_backup_enabled: false,
        auto_backup_interval: 7,
        last_backup: null
    };
}

// Guardar configuración
async function saveConfiguration() {
    try {
        config.username = document.getElementById('username-entry').value.trim() || 'Player';
        await window.electronAPI.saveConfig(config);
    } catch (error) {
        console.error('Error al guardar configuración:', error);
    }
}

// Aplicar configuración
function applyConfiguration() {
    const usernameEntry = document.getElementById('username-entry');
    // Si hay un perfil seleccionado, usar su username, sino dejar vacío
    if (config.current_profile && config.profiles && config.profiles[config.current_profile]) {
        usernameEntry.value = config.profiles[config.current_profile].username || '';
    } else if (config.username) {
        usernameEntry.value = config.username;
    } else {
        usernameEntry.value = '';
    }
    updateRAMLabel(config.ram || 2.0);
}

// Actualizar label de RAM
function updateRAMLabel(value) {
    const ramValue = document.getElementById('ram-value');
    if (Number.isInteger(value)) {
        ramValue.textContent = `${value}GB`;
    } else {
        ramValue.textContent = `${value}GB`;
    }
}

// Actualizar estado del botón Play/Instalar
function updatePlayButtonState() {
    const playButton = document.getElementById('play-button');
    if (!playButton) return;
    
    // Si hay un proceso corriendo, mantener el botón deshabilitado
    if (gameProcess) {
        playButton.disabled = true;
        playButton.textContent = 'Minecraft en ejecución...';
        playButton.classList.add('disabled');
        playButton.classList.remove('install-mode');
        return;
    }
    
    // Si hay una instalación en progreso, mantener el botón deshabilitado
    if (isInstalling) {
        playButton.disabled = true;
        playButton.textContent = 'Instalando...';
        playButton.classList.add('disabled');
        playButton.classList.remove('install-mode');
        return;
    }
    
    // Si no hay proceso corriendo, actualizar según el estado de instalación
    if (isVersionInstalled) {
        playButton.textContent = 'Play';
        playButton.disabled = false;
        playButton.classList.remove('install-mode');
        playButton.classList.remove('disabled');
    } else {
        playButton.textContent = 'Instalar';
        playButton.disabled = false;
        playButton.classList.add('install-mode');
        playButton.classList.remove('disabled');
    }
}

// Actualizar estado de los iconos de versión (deshabilitar durante instalación)
function updateVersionIconsState() {
    const versionIcons = document.querySelectorAll('.version-icon');
    versionIcons.forEach(icon => {
        if (isInstalling) {
            icon.style.opacity = '0.5';
            icon.style.cursor = 'not-allowed';
            icon.style.pointerEvents = 'none';
        } else {
            icon.style.opacity = '1';
            icon.style.cursor = 'pointer';
            icon.style.pointerEvents = 'auto';
        }
    });
}

// Verificar versión instalada
async function checkInstalledVersion() {
    try {
        const versionInfo = availableVersions[versionFixed];
        if (!versionInfo) {
            console.error('Versión no encontrada en availableVersions:', versionFixed);
            isVersionInstalled = false;
            updateStatus('Versión desconocida', 'red');
            updatePlayButtonState();
            return;
        }
        
        // Si es un datapack, verificar que el directorio del datapack existe y tiene la estructura correcta
        if (versionInfo.isDatapack) {
            // Obtener el directorio del datapack usando la función de main.js
            const minecraftDirResult = await window.electronAPI.getModsDirectory(versionFixed);
            if (minecraftDirResult && minecraftDirResult.success) {
                // Obtener el directorio base (sin /mods)
                const minecraftDir = minecraftDirResult.modsDir.replace(/[\\/]mods$/, '');
                const versionsDir = minecraftDir + (minecraftDir.includes('\\') ? '\\versions' : '/versions');
                
                try {
                    const dirResult = await window.electronAPI.readDirectory(versionsDir);
                    if (dirResult.success && dirResult.items && dirResult.items.length > 0) {
                        // Buscar una versión instalada que coincida
                        const versions = await window.electronAPI.getInstalledVersions();
                        const currentVersionKey = versionFixed.split('-')[0]; // '1.20.1'
                        
                        for (const version of versions) {
                            const versionId = version.id.toLowerCase();
                            if (versionId.includes(currentVersionKey) && versionId.includes('forge')) {
                                // Verificar que esta versión está en el directorio del datapack
                                const versionDir = versionsDir + (versionsDir.includes('\\') ? '\\' : '/') + version.id;
                                try {
                                    const versionDirResult = await window.electronAPI.readDirectory(versionDir);
                                    if (versionDirResult.success) {
                                        // Verificar que tiene el archivo JSON
                                        const jsonFile = versionDir + (versionDir.includes('\\') ? '\\' : '/') + version.id + '.json';
                                        try {
                                            const jsonResult = await window.electronAPI.readFile(jsonFile);
                                            if (jsonResult.success) {
                                                actualVersionId = version.id;
                                                isVersionInstalled = true;
                                                console.log(`Datapack "${versionInfo.display}" encontrado instalado`);
                                                console.log(`ID real de la versión: ${actualVersionId}`);
                                                updateStatus(`Listo - ${versionInfo.datapackName}`, 'secondary');
                                                updatePlayButtonState();
                                                return;
                                            }
                                        } catch (e) {
                                            // Continuar buscando
                                        }
                                    }
                                } catch (e) {
                                    // Continuar buscando
                                }
                            }
                        }
                    }
                } catch (e) {
                    console.log('No se pudo leer el directorio de versions:', e);
                }
            }
            
            // Datapack no instalado
            actualVersionId = null;
            console.log(`Datapack "${versionInfo.display}" NO está instalado`);
            isVersionInstalled = false;
            updateStatus(`"${versionInfo.datapackName}" no instalado - Click en Instalar`, 'orange');
            updatePlayButtonState();
            return;
        }
        
        // Para versiones normales, verificar que la versión existe en el directorio correcto
        const versions = await window.electronAPI.getInstalledVersions();
        const currentVersionKey = versionFixed.split('-')[0]; // '1.20.1' o '1.12.2'
        const forgeType = versionFixed.includes('forge') ? 'forge' : '';
        
        // Obtener el directorio correcto para esta versión
        const minecraftDirResult = await window.electronAPI.getModsDirectory(versionFixed);
        if (!minecraftDirResult || !minecraftDirResult.success) {
            console.log(`No se pudo obtener directorio para ${versionInfo.display}`);
            actualVersionId = null;
            isVersionInstalled = false;
            updateStatus('Versión no instalada', 'orange');
            updatePlayButtonState();
            return;
        }
        
        const minecraftDir = minecraftDirResult.modsDir.replace(/[\\/]mods$/, '');
        const versionsDir = minecraftDir + (minecraftDir.includes('\\') ? '\\versions' : '/versions');
        
        // Verificar que el directorio de versions existe
        try {
            const dirResult = await window.electronAPI.readDirectory(versionsDir);
            if (!dirResult.success || !dirResult.items || dirResult.items.length === 0) {
                console.log(`Directorio de versions vacío o no existe: ${versionsDir}`);
                actualVersionId = null;
                isVersionInstalled = false;
                updateStatus('Versión no instalada', 'orange');
                updatePlayButtonState();
                return;
            }
            
            // Buscar versión que coincida en el directorio correcto
            let versionFound = null;
            for (const version of versions) {
                const versionId = version.id.toLowerCase();
                if (versionId.includes(currentVersionKey) && (forgeType === '' || versionId.includes(forgeType))) {
                    // Verificar que esta versión existe en el directorio correcto
                    const versionDir = versionsDir + (versionsDir.includes('\\') ? '\\' : '/') + version.id;
                    try {
                        const versionDirResult = await window.electronAPI.readDirectory(versionDir);
                        if (versionDirResult.success) {
                            // Verificar que tiene el archivo JSON necesario
                            const jsonFile = versionDir + (versionDir.includes('\\') ? '\\' : '/') + version.id + '.json';
                            try {
                                const jsonResult = await window.electronAPI.readFile(jsonFile);
                                if (jsonResult.success) {
                                    versionFound = version.id;
                                    break;
                                }
                            } catch (e) {
                                console.log(`No se encontró JSON para ${version.id}:`, e);
                                // Continuar buscando
                            }
                        }
                    } catch (e) {
                        // Versión no encontrada en este directorio, continuar
                        console.log(`Versión ${version.id} no encontrada en ${versionsDir}`);
                    }
                }
            }
            
            if (versionFound) {
                actualVersionId = versionFound;
                console.log(`Versión ${versionInfo.display} encontrada instalada en ${versionsDir}`);
                console.log(`ID real de la versión: ${actualVersionId}`);
                isVersionInstalled = true;
                updateStatus('Listo', 'secondary');
                updatePlayButtonState();
            } else {
                actualVersionId = null;
                console.log(`Versión ${versionInfo.display} NO está instalada en ${versionsDir}`);
                isVersionInstalled = false;
                updateStatus('Versión no instalada', 'orange');
                updatePlayButtonState();
            }
        } catch (e) {
            console.error(`Error al verificar directorio de versions: ${e}`);
            actualVersionId = null;
            isVersionInstalled = false;
            updateStatus('Error al verificar versión', 'red');
            updatePlayButtonState();
        }
    } catch (error) {
        console.error('Error al verificar versión:', error);
        isVersionInstalled = false;
        updateStatus('Error al verificar versión', 'red');
        updatePlayButtonState();
    }
}

// Formatear tiempo restante
function formatTimeRemaining(seconds) {
    if (seconds <= 0) return '0s';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0) {
        return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
}

// Actualizar barra de progreso con tiempo
function updateInstallationProgress(progress, timeRemaining) {
    const progressContainer = document.getElementById('progress-container');
    const progressBar = progressContainer?.querySelector('.progress-bar');
    const statusLabel = document.getElementById('status-label');
    
    if (progressContainer) {
        progressContainer.style.display = 'block';
    }
    
    if (progressBar) {
        progressBar.style.width = `${progress}%`;
        progressBar.style.transform = 'translateX(0)'; // Remover animación shimmer
        progressBar.classList.add('installing');
    }
    
    if (statusLabel) {
        statusLabel.style.display = 'block';
        const version = availableVersions[versionFixed];
        const versionName = version ? version.display : versionFixed;
        const timeText = formatTimeRemaining(timeRemaining);
        statusLabel.textContent = `Instalando ${versionName}... ${Math.round(progress)}% - ${timeText} restantes`;
        statusLabel.classList.add('green');
        statusLabel.style.opacity = '1';
    }
}

// Instalar versión
async function installVersion() {
    // Verificar token antes de permitir instalar
    if (!isTokenValidated) {
        const status = await window.electronAPI.checkTokenStatus();
        if (!status.validated) {
            showTokenModal();
            showTokenOverlay();
            showErrorAlert('Token no validado. Por favor, ingresa un token válido para continuar.');
            return;
        }
        isTokenValidated = true;
    }
    
    // Prevenir múltiples instalaciones simultáneas
    if (isInstalling) {
        console.warn('Ya hay una instalación en progreso, no se puede iniciar otra');
        await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Instalación en progreso',
            message: `Ya se está instalando "${availableVersions[installingVersionId]?.display || installingVersionId}". Por favor espera a que termine antes de cambiar de versión.`
        });
        return;
    }
    
    // Marcar que hay una instalación en progreso
    isInstalling = true;
    installingVersionId = versionFixed;
    
    // Deshabilitar iconos de versión durante la instalación
    updateVersionIconsState();
    
    // Limpiar intervalo anterior si existe
    if (installationInterval) {
        clearInterval(installationInterval);
        installationInterval = null;
    }
    
    const playButton = document.getElementById('play-button');
    if (playButton) {
        playButton.disabled = true;
        playButton.textContent = 'Instalando...';
    }
    
    showProgress(true);
    installationProgress = 0;
    installationTimeRemaining = 120; // Estimación inicial: 2 minutos
    
    const version = availableVersions[versionFixed];
    const versionName = version ? version.display : versionFixed;
    
    // Mostrar barra de progreso y estado
    updateInstallationProgress(0, installationTimeRemaining);
    updateStatus('Iniciando instalación...', 'orange');
    
    try {
        // Llamar a la función real de instalación
        console.log('Llamando a installMinecraftVersion con versión:', versionFixed);
        
        const result = await window.electronAPI.installMinecraftVersion({
            version: versionFixed
        });
        
        console.log('Resultado de instalación:', result);
        
        if (result.success) {
            // Instalación exitosa
            installationProgress = 100;
            installationTimeRemaining = 0;
            updateInstallationProgress(100, 0);
            updateStatus('Instalación completada', 'green');
            
            // Guardar el ID real de la versión instalada
            if (result.version_id) {
                actualVersionId = result.version_id;
                console.log('Version ID guardado después de instalación:', actualVersionId);
            }
            
            // Esperar un momento para que los archivos se escriban completamente
            await new Promise(resolve => setTimeout(resolve, 1000));
            
            // Verificar versión instalada para actualizar el estado
            await checkInstalledVersion();
            
            // Asegurar que el estado se actualice correctamente
            if (actualVersionId) {
                isVersionInstalled = true;
                console.log('Versión marcada como instalada:', actualVersionId);
            }
            
            // Restaurar barra de progreso normal
            const progressBar = document.getElementById('progress-container')?.querySelector('.progress-bar');
            if (progressBar) {
                progressBar.style.width = '0%';
                progressBar.style.transform = 'translateX(-100%)';
                progressBar.classList.remove('installing');
            }
            
            // Ocultar barra después de un momento
            setTimeout(() => {
                showProgress(false);
                const statusLabel = document.getElementById('status-label');
                if (statusLabel) {
                    statusLabel.textContent = 'Listo';
                    statusLabel.style.display = 'none';
                }
                updatePlayButtonState();
            }, 2000);
            
        } else {
            // Error en la instalación
            throw new Error(result.error || 'Error desconocido al instalar la versión');
        }
        
    } catch (error) {
        console.error('Error en installVersion:', error);
        showProgress(false);
        isVersionInstalled = false;
        updateStatus('Error en la instalación', 'red');
        updatePlayButtonState();
        showErrorAlert(`Error al instalar la versión: ${error.message}`);
        throw error;
    } finally {
        // Siempre marcar que la instalación terminó (éxito o error)
        isInstalling = false;
        installingVersionId = null;
        console.log('Instalación finalizada, se pueden cambiar versiones nuevamente');
        
        // Rehabilitar iconos de versión
        updateVersionIconsState();
        
        // Actualizar estado del botón
        updatePlayButtonState();
    }
}

// Setup event listeners
function setupEventListeners() {
    // Username entry
    const usernameEntry = document.getElementById('username-entry');
    usernameEntry.addEventListener('input', saveConfiguration);
    usernameEntry.addEventListener('blur', saveConfiguration);
    
    // Play button
    document.getElementById('play-button').addEventListener('click', play);
    
    // Settings button
    document.getElementById('settings-button').addEventListener('click', () => {
        const modal = document.getElementById('settings-modal');
        modal.classList.add('show');
        modal.style.display = 'flex';
        loadSettingsTabs();
    });
    
    // Tab buttons
    document.querySelectorAll('.tab-button').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabName = btn.dataset.tab;
            switchTab(tabName);
        });
    });
    
    // RAM slider
    const ramSlider = document.getElementById('ram-slider');
    if (ramSlider) {
        ramSlider.value = config.ram || 2.0;
        ramSlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            document.getElementById('ram-display').textContent = 
                Number.isInteger(value) ? `${value}GB` : `${value}GB`;
        });
    }
    
    // Resolution presets
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.getElementById('width-input').value = btn.dataset.width;
            document.getElementById('height-input').value = btn.dataset.height;
        });
    });
    
    // Drag and drop para mods
    setupDragAndDrop();
    setupTexturePacksDragAndDrop();
    
    // Inicializar búsqueda de mods
    initializeModsSearch();
    
    // Listener para token input (Enter key)
    const tokenInput = document.getElementById('token-input');
    if (tokenInput) {
        tokenInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                submitToken();
            }
        });
    }
}

// Configurar drag and drop para mods
function setupDragAndDrop() {
    const modsDropArea = document.getElementById('mods-drop-area');
    if (!modsDropArea) return;
    
    // Prevenir comportamientos por defecto
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        modsDropArea.addEventListener(eventName, preventDefaults, false);
        document.body.addEventListener(eventName, preventDefaults, false);
    });
    
    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }
    
    // Efectos visuales al arrastrar
    ['dragenter', 'dragover'].forEach(eventName => {
        modsDropArea.addEventListener(eventName, () => {
            modsDropArea.classList.add('drag-over');
        }, false);
    });
    
    ['dragleave', 'drop'].forEach(eventName => {
        modsDropArea.addEventListener(eventName, () => {
            modsDropArea.classList.remove('drag-over');
        }, false);
    });
    
    // Manejar drop
    modsDropArea.addEventListener('drop', async (e) => {
        const files = Array.from(e.dataTransfer.files);
        
        if (files.length === 0) {
            return;
        }
        
        // Procesar cada elemento arrastrado
        for (const file of files) {
            const filePath = file.path;
            if (!filePath) continue;
            
            const fileName = file.name.toLowerCase();
            const hasExtension = fileName.endsWith('.jar') || fileName.endsWith('.zip');
            
            // Si tiene extensión .jar o .zip, tratar como archivo
            if (hasExtension) {
                await processModFile(filePath);
            } else {
                // Si no tiene extensión conocida, intentar como carpeta
                // Primero verificar si es un directorio intentando leerlo
                try {
                    const dirResult = await window.electronAPI.readDirectory(filePath);
                    if (dirResult.success && dirResult.items) {
                        // Es una carpeta, procesarla
                        await processModFolder(filePath);
                    } else {
                        // No es carpeta, ignorar
                        console.log(`Ignorando: ${filePath} - no es carpeta ni archivo válido`);
                    }
                } catch (error) {
                    // Si falla al leer como directorio, podría ser un archivo sin extensión
                    // Intentar como carpeta de todas formas (por si acaso)
                    try {
                        await processModFolder(filePath);
                    } catch (e) {
                        console.log(`No se pudo procesar: ${filePath}`);
                    }
                }
            }
        }
    }, false);
}

// Cambiar tab con lazy loading
function switchTab(tabName) {
    // Usar requestAnimationFrame para mejor rendimiento
    requestAnimationFrame(() => {
        // Desactivar todos los tabs
        const activeButton = document.querySelector('.tab-button.active');
        const activePane = document.querySelector('.tab-pane.active');
        
        if (activeButton) activeButton.classList.remove('active');
        if (activePane) activePane.classList.remove('active');
        
        // Activar tab seleccionado
        const newButton = document.querySelector(`[data-tab="${tabName}"]`);
        const newPane = document.getElementById(`tab-${tabName}`);
        
        if (newButton) newButton.classList.add('active');
        if (newPane) {
            newPane.classList.add('active');
            // Cargar contenido del tab si no está cargado (lazy loading)
            loadTabContent(tabName);
        }
    });
}

// Cargar contenido de un tab específico (lazy loading)
function loadTabContent(tabName) {
    // Evitar cargar múltiples veces
    if (loadedTabs.has(tabName)) {
        return;
    }
    
    loadedTabs.add(tabName);
    
    // Cargar contenido según el tab
    switch(tabName) {
        case 'mods':
            loadModsList();
            break;
        case 'texturepacks':
            loadTexturePacksList();
            break;
        case 'profiles':
            loadProfilesList();
            break;
        case 'servers':
            loadServersList();
            break;
        case 'appearance':
            loadThemesList();
            break;
        case 'info':
            loadInfoSections();
            break;
    }
}

// Cargar configuración en tabs
function loadSettingsTabs() {
    // Juego tab
    const ramSlider = document.getElementById('ram-slider');
    if (ramSlider) {
        ramSlider.value = config.ram || 2.0;
        document.getElementById('ram-display').textContent = 
            `${config.ram || 2.0}GB`;
    }
    
    const widthInput = document.getElementById('width-input');
    const heightInput = document.getElementById('height-input');
    if (widthInput && heightInput) {
        widthInput.value = config.resolution?.width || 854;
        heightInput.value = config.resolution?.height || 480;
    }
    
    const fullscreenCheck = document.getElementById('fullscreen-check');
    if (fullscreenCheck) {
        fullscreenCheck.checked = config.fullscreen || false;
    }
    
    // Cargar contenido de tabs en settings cuando se abre el modal (lazy loading)
    const activeTab = document.querySelector('.tab-button.active');
    if (activeTab) {
        const tabName = activeTab.getAttribute('data-tab');
        loadTabContent(tabName);
    }
}

// Guardar configuración de juego
async function saveGameConfig() {
    try {
        const ramSlider = document.getElementById('ram-slider');
        config.ram = parseFloat(ramSlider.value);
        
        const widthInput = document.getElementById('width-input');
        const heightInput = document.getElementById('height-input');
        config.resolution = {
            width: parseInt(widthInput.value),
            height: parseInt(heightInput.value)
        };
        
        const fullscreenCheck = document.getElementById('fullscreen-check');
        config.fullscreen = fullscreenCheck.checked;
        
        await window.electronAPI.saveConfig(config);
        updateRAMLabel(config.ram);
        
        await window.electronAPI.showMessageBox({
            type: 'info',
            title: 'Configuración',
            message: 'Configuración guardada correctamente'
        });
    } catch (error) {
        showErrorAlert(`Error al guardar: ${error.message}`);
    }
}

// Jugar o Instalar
async function play() {
    // Verificar si hay mantenimiento activo
    if (activeMaintenanceAlert) {
        showErrorAlert('El launcher está en modo mantenimiento. Por favor, espera a que termine el mantenimiento.');
        return;
    }
    
    // Verificar token antes de permitir jugar
    if (!isTokenValidated) {
        const status = await window.electronAPI.checkTokenStatus();
        if (!status.validated) {
            showTokenModal();
            showTokenOverlay();
            showErrorAlert('Token no validado. Por favor, ingresa un token válido para continuar.');
            return;
        }
        isTokenValidated = true;
    }
    
    // Verificar que haya un perfil seleccionado
    if (!config.profiles || Object.keys(config.profiles).length === 0) {
        await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Advertencia',
            message: 'No hay perfiles creados. Por favor, crea un perfil primero.'
        });
        return;
    }
    
    if (!config.current_profile || !config.profiles[config.current_profile]) {
        await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Advertencia',
            message: 'No hay un perfil seleccionado. Por favor, selecciona un perfil primero.'
        });
        return;
    }
    
    // Si la versión NO está instalada, instalar en lugar de jugar
    if (!isVersionInstalled) {
        console.log('Versión no instalada, iniciando instalación...');
        await installVersion();
        // Después de instalar, verificar que se instaló correctamente
        await checkInstalledVersion();
        // Si después de instalar aún no está instalada, mostrar error
        if (!isVersionInstalled) {
            showErrorAlert('La instalación no se completó correctamente. Por favor intenta instalar nuevamente.');
            return;
        }
    }
    
    // Verificar que tenemos el ID real de la versión instalada
    if (!actualVersionId) {
        console.warn('actualVersionId no está establecido, verificando versión nuevamente...');
        await checkInstalledVersion();
        if (!actualVersionId || !isVersionInstalled) {
            showErrorAlert('No se pudo encontrar la versión instalada. Por favor instala la versión primero.');
            return;
        }
    }
    
    const username = document.getElementById('username-entry').value.trim();
    if (!username) {
        await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Advertencia',
            message: 'Ingresa un nombre de usuario'
        });
        return;
    }
    
    if (!versionFixed) {
        await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Advertencia',
            message: 'La versión aún se está instalando. Por favor espera.'
        });
        return;
    }
    
    const playButton = document.getElementById('play-button');
    playButton.disabled = true;
    showProgress(true);
    updateStatus('Iniciando...', 'green');
    
    try {
        console.log('=== INICIANDO PLAY ===');
        console.log('Username:', username);
        console.log('Version seleccionada:', versionFixed);
        console.log('ID real de versión:', actualVersionId);
        console.log('Config:', config);
        
        // IMPORTANTE: Usar versionFixed (el ID del perfil/datapack seleccionado) 
        // en lugar de actualVersionId para que cada perfil use su propio directorio aislado
        // actualVersionId es solo para verificar que la versión está instalada
        const versionToLaunch = versionFixed;
        console.log('Versión a lanzar (perfil/datapack):', versionToLaunch);
        console.log('ID real de versión instalada:', actualVersionId);
        
        // Validación final antes de lanzar
        if (!actualVersionId) {
            throw new Error('No se pudo determinar la versión instalada. Por favor instala la versión primero.');
        }
        
        const result = await window.electronAPI.launchMinecraft({
            username: username,
            version: versionToLaunch,
            actualVersionId: actualVersionId  // Pasar también el ID real para encontrar la versión instalada
        });
        
        console.log('Resultado del lanzamiento:', result);
        
        if (result.success) {
            console.log('✓ Minecraft lanzado exitosamente. PID:', result.pid);
            gameProcess = result.pid;
            config.game_process = result.pid;
            config.session_start = new Date().toISOString();
            await saveConfiguration();
            updateStatus('Minecraft iniciado', 'green');
            
            // Mantener el botón deshabilitado mientras Minecraft esté corriendo
            playButton.disabled = true;
            playButton.textContent = 'Minecraft en ejecución...';
            playButton.classList.add('disabled');
            
            // NO reactivar el botón aquí - se reactivará cuando el proceso termine
            showProgress(false);
        } else {
            console.error('✗ Error al lanzar Minecraft:', result.error);
            updateStatus('Error', 'red');
            showErrorAlert(`Error al iniciar Minecraft: ${result.error}`);
            // Si hay error, reactivar el botón
            playButton.disabled = false;
            showProgress(false);
        }
    } catch (error) {
        console.error('✗ Excepción al lanzar Minecraft:', error);
        console.error('Stack:', error.stack);
        updateStatus('Error', 'red');
        showErrorAlert(`Error al iniciar Minecraft: ${error.message}`);
        // Si hay excepción, reactivar el botón
        playButton.disabled = false;
        showProgress(false);
    }
}

// Actualizar estado
function updateStatus(message, color = 'secondary') {
    const statusLabel = document.getElementById('status-label');
    statusLabel.textContent = message;
    
    const colors = {
        green: 'var(--verde)',
        red: 'red',
        orange: 'orange',
        secondary: 'var(--texto-secundario)'
    };
    
    statusLabel.style.color = colors[color] || colors.secondary;
}

// Mostrar/ocultar progreso
function showProgress(show) {
    const progressContainer = document.getElementById('progress-container');
    progressContainer.style.display = show ? 'block' : 'none';
}

// Abrir settings
function openSettings() {
    // Verificar si hay mantenimiento activo
    if (activeMaintenanceAlert) {
        showErrorAlert('El launcher está en modo mantenimiento. Por favor, espera a que termine el mantenimiento.');
        return;
    }
    const modal = document.getElementById('settings-modal');
    modal.classList.add('show');
    modal.style.display = 'flex';
    loadSettingsTabs();
}

// Abrir perfiles rápidamente
function openProfilesQuick() {
    // Verificar si hay mantenimiento activo
    if (activeMaintenanceAlert) {
        showErrorAlert('El launcher está en modo mantenimiento. Por favor, espera a que termine el mantenimiento.');
        return;
    }
    const modal = document.getElementById('settings-modal');
    modal.classList.add('show');
    modal.style.display = 'flex';
    loadSettingsTabs();
    // Cambiar directamente a la pestaña de perfiles
    setTimeout(() => {
        switchTab('profiles');
    }, 50);
}

// Cerrar settings
function closeSettings() {
    const modal = document.getElementById('settings-modal');
    modal.classList.remove('show');
    setTimeout(() => {
        modal.style.display = 'none';
    }, 300);
}

// Aplicar tema
function applyTheme(theme) {
    document.body.className = '';
    if (theme !== 'dark') {
        document.body.classList.add(`theme-${theme}`);
    }
    currentTheme = theme;
}

// Gestión de mods
// Procesar carpeta de mods (copia todos los .jar dentro)
async function processModFolder(folderPath) {
    try {
        showProgress(true);
        updateStatus('Buscando mods en carpeta...', 'green');
        
        const modsDir = await getModsDirectory(versionFixed);
        await window.electronAPI.createDirectory(modsDir);
        
        // Leer contenido de la carpeta
        const result = await window.electronAPI.readDirectory(folderPath);
        
        if (!result.success || !result.items) {
            throw new Error(result.error || 'Error al leer carpeta');
        }
        
        // Filtrar solo archivos .jar (no directorios)
        const jarFiles = result.items.filter(item => {
            return !item.isDirectory && item.name && item.name.toLowerCase().endsWith('.jar');
        });
        
        if (jarFiles.length === 0) {
            updateStatus('No se encontraron archivos .jar en la carpeta', 'orange');
            showProgress(false);
            return;
        }
        
        updateStatus(`Instalando ${jarFiles.length} mod(s)...`, 'green');
        
        // Copiar cada archivo .jar
        let successCount = 0;
        for (const jarFile of jarFiles) {
            const srcPath = `${folderPath}/${jarFile.name}`;
            const destPath = `${modsDir}/${jarFile.name}`;
            
            const copyResult = await window.electronAPI.copyFile(srcPath, destPath);
            if (copyResult.success) {
                successCount++;
            }
        }
        
        if (successCount > 0) {
            updateStatus(`${successCount} mod(s) instalado(s) correctamente`, 'green');
            await loadModsList();
        } else {
            throw new Error('No se pudieron instalar los mods');
        }
        
        showProgress(false);
    } catch (error) {
        updateStatus('Error', 'red');
        showErrorAlert(`Error al procesar carpeta: ${error.message}`);
        showProgress(false);
    }
}

// Procesar archivo de mod (detecta .jar o .zip automáticamente)
async function processModFile(filePath) {
    if (!filePath) return;
    
    try {
        showProgress(true);
        updateStatus('Instalando mod...', 'green');
        
        const modsDir = await getModsDirectory(versionFixed);
        await window.electronAPI.createDirectory(modsDir);
        
        // Detectar extensión del archivo
        const fileExtension = filePath.toLowerCase().split('.').pop();
        
        if (fileExtension === 'jar') {
            // Si es .jar, copiar directamente
            const fileName = filePath.split(/[\\/]/).pop();
            const destPath = `${modsDir}/${fileName}`;
            
            const result = await window.electronAPI.copyFile(filePath, destPath);
            
            if (result.success) {
                updateStatus('Mod instalado correctamente', 'green');
                await loadModsList();
            } else {
                throw new Error(result.error || 'Error al copiar archivo');
            }
        } else if (fileExtension === 'zip') {
            // Si es .zip, extraer contenido
            console.log(`Extrayendo ZIP: ${filePath} a ${modsDir}`);
            const result = await window.electronAPI.extractZip(filePath, modsDir);
            
            if (result.success) {
                updateStatus('Mods instalados correctamente', 'green');
                await loadModsList();
            } else {
                console.error('Error al extraer ZIP:', result.error);
                throw new Error(result.error || 'Error al extraer archivo ZIP');
            }
        } else {
            throw new Error('Formato de archivo no soportado. Solo se permiten archivos .jar o .zip');
        }
        
        showProgress(false);
    } catch (error) {
        updateStatus('Error', 'red');
        showErrorAlert(`Error al instalar mod: ${error.message}`);
        showProgress(false);
    }
}

// Agregar mod (detecta .jar o .zip automáticamente)
async function addMod() {
    try {
        const filePath = await window.electronAPI.selectFile({
            title: 'Seleccionar archivo de mod (.jar o .zip)',
            filters: [
                { name: 'Archivos de mod', extensions: ['jar', 'zip'] },
                { name: 'Archivos JAR', extensions: ['jar'] },
                { name: 'Archivos ZIP', extensions: ['zip'] },
                { name: 'Todos los archivos', extensions: ['*'] }
            ]
        });
        
        if (!filePath) return;
        
        await processModFile(filePath);
    } catch (error) {
        updateStatus('Error', 'red');
        showErrorAlert(`Error al seleccionar archivo: ${error.message}`);
    }
}

async function installModsFromZip() {
    try {
        const filePath = await window.electronAPI.selectFile({
            title: 'Seleccionar archivo ZIP de mods',
            filters: [
                { name: 'Archivos ZIP', extensions: ['zip'] },
                { name: 'Todos los archivos', extensions: ['*'] }
            ]
        });
        
        if (!filePath) return;
        
        showProgress(true);
        updateStatus('Instalando mods...', 'green');
        
        const modsDir = await getModsDirectory(versionFixed);
        await window.electronAPI.createDirectory(modsDir);
        
        const result = await window.electronAPI.extractZip(filePath, modsDir);
        
        if (result.success) {
            updateStatus('Mods instalados correctamente', 'green');
            await loadModsList();
        } else {
            throw new Error(result.error || 'Error desconocido');
        }
        
        showProgress(false);
    } catch (error) {
        updateStatus('Error', 'red');
        showErrorAlert(`Error al instalar mods: ${error.message}`);
        showProgress(false);
    }
}

async function installModsFromURL() {
    try {
        const url = await showURLModal();
        if (!url) return;
        
        // Validar URL básica
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showErrorAlert('La URL debe comenzar con http:// o https://');
            return;
        }
        
        showProgress(true);
        updateStatus('Descargando mods...', 'green');
        
        const modsDir = await getModsDirectory(versionFixed);
        await window.electronAPI.createDirectory(modsDir);
        
        const tempZip = `${modsDir}/temp_mods.zip`;
        const fileName = url.split('/').pop().split('?')[0] || 'mods.zip';
        
        console.log(`Descargando desde: ${url}`);
        console.log(`Guardando en: ${tempZip}`);
        
        // Mostrar notificación de descarga
        showDownloadNotification(fileName);
        
        // Escuchar eventos de progreso
        const progressHandler = (event, data) => {
            if (data && data.percent >= 0) {
                updateDownloadProgress(data.percent);
            }
        };
        
        const completeHandler = () => {
            updateDownloadProgress(100);
        };
        
        const errorHandler = (event, data) => {
            hideDownloadNotification();
            console.error('Error en descarga:', data?.error);
        };
        
        const startedHandler = (event, data) => {
            if (data && data.fileName) {
                showDownloadNotification(data.fileName);
            }
        };
        
        // Agregar listeners temporales
        window.electronAPI.on('download-started', startedHandler);
        window.electronAPI.on('download-progress', progressHandler);
        window.electronAPI.on('download-complete', completeHandler);
        window.electronAPI.on('download-error', errorHandler);
        
        const downloadResult = await window.electronAPI.downloadFile(url, tempZip);
        
        // Remover listeners
        window.electronAPI.removeListener('download-started', startedHandler);
        window.electronAPI.removeListener('download-progress', progressHandler);
        window.electronAPI.removeListener('download-complete', completeHandler);
        window.electronAPI.removeListener('download-error', errorHandler);
        
        if (!downloadResult.success) {
            hideDownloadNotification();
            console.error('Error en descarga:', downloadResult.error);
            throw new Error(downloadResult.error || 'Error al descargar archivo');
        }
        
        console.log('Descarga completada, extrayendo...');
        updateStatus('Instalando mods...', 'green');
        updateDownloadProgress(100);
        
        // Ocultar notificación después de un momento
        setTimeout(() => {
            hideDownloadNotification();
        }, 1000);
        
        console.log(`Extrayendo ZIP temporal: ${tempZip} a ${modsDir}`);
        
        const extractResult = await window.electronAPI.extractZip(tempZip, modsDir);
        
        if (!extractResult.success) {
            console.error('Error en extracción:', extractResult.error);
        } else {
            console.log('Extracción completada exitosamente');
        }
        
        // Eliminar archivo temporal
        try {
            await window.electronAPI.deleteFile(tempZip);
            console.log('Archivo temporal eliminado');
        } catch (e) {
            console.warn('No se pudo eliminar archivo temporal:', e);
        }
        
        if (extractResult.success) {
            updateStatus('Mods instalados correctamente', 'green');
            await loadModsList();
        } else {
            throw new Error(extractResult.error || 'Error al extraer');
        }
        
        showProgress(false);
    } catch (error) {
        hideDownloadNotification();
        updateStatus('Error', 'red');
        console.error('Error al instalar mods desde URL:', error);
        showErrorAlert(`Error al instalar mods desde URL: ${error.message}`);
        showProgress(false);
    }
}

// Cambiar versión de Minecraft
async function switchVersion(versionId) {
    // Verificar si hay mantenimiento activo
    if (activeMaintenanceAlert) {
        showErrorAlert('El launcher está en modo mantenimiento. Por favor, espera a que termine el mantenimiento.');
        return;
    }
    // Prevenir cambios de versión durante la instalación
    if (isInstalling) {
        const installingVersion = availableVersions[installingVersionId];
        const installingName = installingVersion ? installingVersion.display : installingVersionId;
        await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Instalación en progreso',
            message: `No se puede cambiar de versión mientras se está instalando "${installingName}". Por favor espera a que termine la instalación.`
        });
        return;
    }
    
    if (!availableVersions[versionId]) {
        console.error('Versión no disponible:', versionId);
        return;
    }
    
    console.log('=== CAMBIANDO VERSIÓN ===');
    console.log('Versión solicitada:', versionId);
    console.log('Versión anterior:', versionFixed);
    
    // Actualizar la versión ANTES de hacer cualquier otra cosa
    versionFixed = versionId;
    const version = availableVersions[versionId];
    
    // Limpiar cache de directorio de mods para forzar actualización
    delete modsDirectoryCache[versionId];
    
    console.log('Versión establecida a:', versionFixed);
    console.log('Información de versión:', version);
    
    // Actualizar iconos visualmente
    document.querySelectorAll('.version-icon').forEach(icon => {
        icon.classList.remove('active');
        // Manejar casos especiales para versiones con identificadores adicionales
        let iconMatch = false;
        if (versionId === '1.20.1-forge-datapack') {
            iconMatch = icon.id === 'version-1.20.1-datapack';
        } else if (versionId === '1.20.1-forge-mipolla-con-cebolla') {
            iconMatch = icon.id === 'version-1.20.1-mipolla';
        } else {
            const versionNumber = versionId.split('-')[0]; // '1.20.1' o '1.12.2'
            iconMatch = icon.id === `version-${versionNumber}`;
        }
        if (iconMatch) {
            icon.classList.add('active');
            console.log('Icono activado:', icon.id);
        }
    });
    
    // Actualizar label de versión si existe
    const versionLabel = document.querySelector('.version-label');
    if (versionLabel) {
        versionLabel.textContent = version.display;
    }
    
    // Recargar lista de mods para la nueva versión
    console.log('Recargando lista de mods para:', version.display);
    await loadModsList();
    
    // Verificar si la versión está instalada (sin sobrescribir versionFixed)
    console.log('Verificando versión instalada...');
    await checkInstalledVersion();
    
    // Verificar que versionFixed no fue sobrescrito
    if (versionFixed !== versionId) {
        console.error('ERROR: versionFixed fue sobrescrito!', versionFixed, 'esperado:', versionId);
        versionFixed = versionId; // Restaurar
    }
    
    console.log('Versión final confirmada:', versionFixed);
    updateStatus(`Versión cambiada a ${version.display}`, 'green');
}

// Cargar lista de mods
async function loadModsList() {
    try {
        const modsList = document.getElementById('mods-list');
        if (!modsList) return;
        
        // Usar el directorio de mods de la versión actual (obtenido dinámicamente)
        const modsDir = await getModsDirectory(versionFixed);
        const result = await window.electronAPI.listFiles(modsDir, '.jar');
        
        if (!result.success) {
            modsList.innerHTML = '<div class="empty-state">Error al cargar mods</div>';
            allModsItems = [];
            return;
        }
        
        const mods = result.files || [];
        
        if (mods.length === 0) {
            modsList.innerHTML = '<div class="empty-state">No hay mods instalados</div>';
            allModsItems = [];
            return;
        }
        
        modsList.innerHTML = mods.map(mod => `
            <div class="list-item" data-mod-name="${mod}">
                <div class="list-item-content">
                    <div class="list-item-title">${mod}</div>
                    <div class="list-item-subtitle">Archivo JAR</div>
                </div>
                <div class="list-item-actions">
                    <button class="list-item-button delete" onclick="showDeleteConfirmation('${mod}')" title="Eliminar">🗑️</button>
                </div>
            </div>
        `).join('');
        
        // Actualizar items para búsqueda después de cargar
        setTimeout(() => {
            allModsItems = Array.from(modsList.querySelectorAll('.list-item'));
            // Aplicar filtro actual si existe
            const searchInput = document.getElementById('mods-search-input');
            if (searchInput && searchInput.value.trim()) {
                handleModsSearch(searchInput.value.trim());
            }
        }, 100);
    } catch (error) {
        const modsList = document.getElementById('mods-list');
        if (modsList) {
            modsList.innerHTML = '<div class="empty-state">Error al cargar mods</div>';
        }
        allModsItems = [];
    }
}

async function refreshModsList() {
    await loadModsList();
}

// Mostrar confirmación inline para borrar mod
function showDeleteConfirmation(modName) {
    const modItem = document.querySelector(`[data-mod-name="${modName}"]`);
    if (!modItem) return;
    
    const actionsDiv = modItem.querySelector('.list-item-actions');
    if (!actionsDiv) return;
    
    // Guardar el HTML original para poder cancelar
    const originalHTML = actionsDiv.innerHTML;
    
    // Reemplazar botón de borrar con botones de confirmación
    const escapedModName = modName.replace(/'/g, "\\'");
    actionsDiv.innerHTML = `
        <button class="list-item-button confirm-delete" onclick="confirmDeleteMod('${escapedModName}')" title="Confirmar">✓</button>
        <button class="list-item-button cancel-delete" onclick="cancelDeleteMod('${escapedModName}')" title="Cancelar">✕</button>
    `;
    
    // Marcar el item como en modo confirmación
    modItem.classList.add('delete-confirming');
}

// Cancelar eliminación
function cancelDeleteMod(modName) {
    const modItem = document.querySelector(`[data-mod-name="${modName}"]`);
    if (!modItem) return;
    
    const actionsDiv = modItem.querySelector('.list-item-actions');
    if (actionsDiv) {
        // Restaurar el botón de borrar original
        actionsDiv.innerHTML = `<button class="list-item-button delete" onclick="showDeleteConfirmation('${modName.replace(/'/g, "\\'")}')" title="Eliminar">🗑️</button>`;
    }
    
    modItem.classList.remove('delete-confirming');
}

// Confirmar eliminación
async function confirmDeleteMod(modName) {
    try {
        // Usar el directorio de mods de la versión actual
        const modsDir = await getModsDirectory(versionFixed);
        const modPath = `${modsDir}/${modName}`;
        const result = await window.electronAPI.deleteFile(modPath);
        
        if (result.success) {
            await loadModsList();
            updateStatus('Mod eliminado', 'green');
        } else {
            throw new Error(result.error || 'Error al eliminar');
        }
    } catch (error) {
        showErrorAlert(`Error al eliminar mod: ${error.message}`);
        // Restaurar botón original en caso de error
        const modItem = document.querySelector(`[data-mod-name="${modName}"]`);
        if (modItem) {
            const actionsDiv = modItem.querySelector('.list-item-actions');
            if (actionsDiv) {
                actionsDiv.innerHTML = `<button class="list-item-button delete" onclick="showDeleteConfirmation('${modName}')" title="Eliminar">🗑️</button>`;
            }
            modItem.classList.remove('delete-confirming');
        }
    }
}

async function openModsFolder() {
    try {
        // Asegurar que el directorio existe antes de abrir
        const modsDir = await getModsDirectory(versionFixed);
        // Crear el directorio si no existe (getModsDirectory ya lo hace, pero por si acaso)
        await window.electronAPI.createDirectory(modsDir);
        
        const result = await window.electronAPI.openFolder(modsDir);
        if (!result.success) {
            showErrorAlert(`No se pudo abrir la carpeta: ${result.error || 'Error desconocido'}`);
        }
    } catch (error) {
        showErrorAlert(`Error al abrir carpeta de mods: ${error.message}`);
    }
}

// Menú de más opciones para mods
function toggleModsMoreOptions() {
    const menu = document.getElementById('mods-more-options-menu');
    if (menu) {
        menu.classList.toggle('show');
    }
}

function closeModsMoreOptions() {
    const menu = document.getElementById('mods-more-options-menu');
    if (menu) {
        menu.classList.remove('show');
    }
}

// Cerrar menú al hacer clic fuera
document.addEventListener('click', (e) => {
    const menu = document.getElementById('mods-more-options-menu');
    const button = e.target.closest('.more-options-container .icon-button');
    if (menu && !menu.contains(e.target) && !button) {
        menu.classList.remove('show');
    }
});

// Funciones de las opciones del menú
async function deleteAllMods() {
    const confirm = await showConfirmModal('¿Eliminar TODOS los mods? Esta acción no se puede deshacer.');
    if (!confirm) return;
    
    try {
        showProgress(true);
        updateStatus('Eliminando mods...', 'orange');
        
        const modsDir = await getModsDirectory(versionFixed);
        const result = await window.electronAPI.readDirectory(modsDir);
        
        if (result.success && result.items) {
            const jarFiles = result.items.filter(item => 
                !item.isDirectory && item.name.toLowerCase().endsWith('.jar')
            );
            
            let deletedCount = 0;
            for (const mod of jarFiles) {
                const modPath = `${modsDir}/${mod.name}`;
                const deleteResult = await window.electronAPI.deleteFile(modPath);
                if (deleteResult.success) {
                    deletedCount++;
                }
            }
            
            await loadModsList();
            updateStatus(`${deletedCount} mod(s) eliminado(s)`, 'green');
        }
        
        showProgress(false);
    } catch (error) {
        showProgress(false);
        showErrorAlert(`Error al eliminar mods: ${error.message}`);
    }
}

async function exportModsList() {
    try {
        const modsDir = await getModsDirectory(versionFixed);
        const result = await window.electronAPI.readDirectory(modsDir);
        
        if (!result.success || !result.items) {
            throw new Error('No se pudo leer la lista de mods');
        }
        
        const jarFiles = result.items
            .filter(item => !item.isDirectory && item.name.toLowerCase().endsWith('.jar'))
            .map(item => item.name);
        
        if (jarFiles.length === 0) {
            showErrorAlert('No hay mods para exportar');
            return;
        }
        
        const modsList = {
            fecha: new Date().toISOString(),
            cantidad: jarFiles.length,
            mods: jarFiles.sort()
        };
        
        const jsonContent = JSON.stringify(modsList, null, 2);
        
        const filePath = await window.electronAPI.saveFile({
            title: 'Exportar lista de mods',
            defaultPath: 'mods_list.json',
            filters: [
                { name: 'Archivos JSON', extensions: ['json'] },
                { name: 'Todos los archivos', extensions: ['*'] }
            ]
        });
        
        if (filePath) {
            const writeResult = await window.electronAPI.writeFile(filePath, jsonContent);
            if (writeResult.success) {
                updateStatus('Lista de mods exportada', 'green');
            } else {
                throw new Error(writeResult.error || 'Error al guardar archivo');
            }
        }
    } catch (error) {
        showErrorAlert(`Error al exportar lista: ${error.message}`);
    }
}

async function sortMods() {
    try {
        const modsList = document.getElementById('mods-list');
        if (!modsList) return;
        
        const items = Array.from(modsList.children);
        items.sort((a, b) => {
            const nameA = a.querySelector('.list-item-title')?.textContent || '';
            const nameB = b.querySelector('.list-item-title')?.textContent || '';
            return nameA.localeCompare(nameB);
        });
        
        items.forEach(item => modsList.appendChild(item));
        updateStatus('Mods ordenados por nombre', 'green');
    } catch (error) {
        showErrorAlert(`Error al ordenar mods: ${error.message}`);
    }
}

// Variables globales para búsqueda
let allModsItems = [];

function initializeModsSearch() {
    const searchInput = document.getElementById('mods-search-input');
    const searchClear = document.getElementById('mods-search-clear');
    
    if (!searchInput) return;
    
    // Actualizar lista de items cuando se carguen los mods
    const updateModsItems = () => {
        const modsList = document.getElementById('mods-list');
        if (modsList) {
            allModsItems = Array.from(modsList.querySelectorAll('.list-item'));
        }
    };
    
    // Observar cambios en la lista de mods
    const modsList = document.getElementById('mods-list');
    if (modsList) {
        const observer = new MutationObserver(updateModsItems);
        observer.observe(modsList, { childList: true, subtree: true });
        updateModsItems();
    }
    
    // Búsqueda en tiempo real
    searchInput.addEventListener('input', (e) => {
        handleModsSearch(e.target.value.trim());
    });
    
    // Mostrar/ocultar botón de limpiar
    searchInput.addEventListener('input', () => {
        if (searchClear) {
            searchClear.style.display = searchInput.value.trim() ? 'flex' : 'none';
        }
    });
    
    // Enfocar con Ctrl+F
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
            e.preventDefault();
            const modsTab = document.getElementById('tab-mods');
            if (modsTab && modsTab.classList.contains('active')) {
                searchInput.focus();
                searchInput.select();
            }
        }
    });
}

// Debounce para búsqueda
let searchTimeout = null;
function handleModsSearch(searchTerm) {
    // Limpiar timeout anterior
    if (searchTimeout) {
        clearTimeout(searchTimeout);
    }
    
    // Debounce: esperar 150ms antes de filtrar
    searchTimeout = setTimeout(() => {
        const modsList = document.getElementById('mods-list');
        if (!modsList) return;
        
        // Si no hay término de búsqueda, mostrar todos los mods
        if (searchTerm === '') {
            allModsItems.forEach(item => {
                item.style.display = '';
            });
            return;
        }
        
        // Filtrar mods
        const searchLower = searchTerm.toLowerCase();
        let firstMatch = null;
        
        // Usar requestAnimationFrame para optimizar DOM updates
        requestAnimationFrame(() => {
            allModsItems.forEach((item) => {
                const title = item.querySelector('.list-item-title')?.textContent || '';
                const matches = title.toLowerCase().includes(searchLower);
                
                if (matches) {
                    item.style.display = '';
                    if (!firstMatch) {
                        firstMatch = item;
                    }
                } else {
                    item.style.display = 'none';
                }
            });
            
            // Hacer scroll al primer resultado si existe
            if (firstMatch) {
                requestAnimationFrame(() => {
                    firstMatch.scrollIntoView({ behavior: 'smooth', block: 'center' });
                });
            }
        });
    }, 150);
}

function clearModsSearch() {
    const searchInput = document.getElementById('mods-search-input');
    const searchClear = document.getElementById('mods-search-clear');
    
    if (searchInput) {
        searchInput.value = '';
        handleModsSearch('');
    }
    
    if (searchClear) {
        searchClear.style.display = 'none';
    }
}

// Mantener función searchMods por compatibilidad pero redirigir al input
function searchMods() {
    const searchInput = document.getElementById('mods-search-input');
    if (searchInput) {
        searchInput.focus();
        searchInput.select();
    }
}


// Atajo de teclado Ctrl+F está configurado en setupEventListeners

async function showModsInfo() {
    try {
        const modsDir = await getModsDirectory(versionFixed);
        const result = await window.electronAPI.readDirectory(modsDir);
        
        if (!result.success || !result.items) {
            throw new Error('No se pudo leer la información de mods');
        }
        
        const jarFiles = result.items.filter(item => 
            !item.isDirectory && item.name.toLowerCase().endsWith('.jar')
        );
        
        const totalSize = jarFiles.reduce((sum, item) => sum + (item.size || 0), 0);
        const sizeMB = (totalSize / 1024 / 1024).toFixed(2);
        
        const info = `Información de Mods
        
Total de mods: ${jarFiles.length}
Tamaño total: ${sizeMB} MB
Ubicación: ${modsDir}`;
        
        await window.electronAPI.showMessageBox({
            type: 'info',
            title: 'Información de Mods',
            message: info
        });
    } catch (error) {
        showErrorAlert(`Error al obtener información: ${error.message}`);
    }
}

async function verifyModsIntegrity() {
    try {
        showProgress(true);
        updateStatus('Verificando integridad...', 'green');
        
        const modsDir = await getModsDirectory(versionFixed);
        const result = await window.electronAPI.listFiles(modsDir, '.jar');
        
        if (!result.success) {
            throw new Error(result.error || 'Error al leer directorio de mods');
        }
        
        const mods = result.files || [];
        
        if (mods.length === 0) {
    await window.electronAPI.showMessageBox({
        type: 'info',
                title: 'Verificación',
                message: 'No hay mods instalados para verificar'
            });
            showProgress(false);
            return;
        }
        
        let validMods = 0;
        let invalidMods = [];
        
        // Verificar cada mod usando el directorio para obtener información del archivo
        const dirResult = await window.electronAPI.readDirectory(modsDir);
        if (dirResult.success && dirResult.items) {
            for (const mod of mods) {
                const fileInfo = dirResult.items.find(item => item.name === mod);
                if (fileInfo && !fileInfo.isDirectory && fileInfo.size > 0) {
                    // Verificar que tiene extensión .jar y tamaño razonable (> 1KB)
                    if (mod.endsWith('.jar') && fileInfo.size > 1024) {
                        validMods++;
                    } else {
                        invalidMods.push(mod);
                    }
                } else {
                    invalidMods.push(mod);
                }
            }
        } else {
            // Fallback: asumir que todos los archivos .jar son válidos si existen
            validMods = mods.filter(m => m.endsWith('.jar')).length;
            invalidMods = mods.filter(m => !m.endsWith('.jar'));
        }
        
        showProgress(false);
        
        let message = `Verificación completada:\n\n`;
        message += `Mods válidos: ${validMods}\n`;
        message += `Mods inválidos: ${invalidMods.length}\n`;
        
        if (invalidMods.length > 0) {
            message += `\nMods con problemas:\n`;
            invalidMods.forEach(mod => message += `- ${mod}\n`);
        }
        
        await window.electronAPI.showMessageBox({
            type: invalidMods.length > 0 ? 'warning' : 'info',
            title: 'Verificación de Integridad',
            message: message
        });
        
        updateStatus('Verificación completada', 'green');
    } catch (error) {
        showProgress(false);
        updateStatus('Error', 'red');
        showErrorAlert(`Error al verificar integridad: ${error.message}`);
    }
}

// Cargar lista de texture packs
async function loadTexturePacksList() {
    try {
        const texturepacksList = document.getElementById('texturepacks-list');
        if (!texturepacksList) return;
        
        const currentVersion = versionFixed || '1.20.1-forge';
        const resourcepacksDir = await getResourcePacksDirectory(currentVersion);
        await window.electronAPI.createDirectory(resourcepacksDir);
        
        const result = await window.electronAPI.readDirectory(resourcepacksDir);
        
        if (!result.success) {
            texturepacksList.innerHTML = '<div class="empty-state">Error al cargar texture packs</div>';
            return;
        }
        
        const packs = result.items.filter(item => 
            item.isDirectory || item.name.endsWith('.zip')
        );
        
        if (packs.length === 0) {
            texturepacksList.innerHTML = '<div class="empty-state">No hay texture packs instalados</div>';
            return;
        }
        
        texturepacksList.innerHTML = packs.map(pack => {
            const size = pack.size ? ` • ${(pack.size / 1024 / 1024).toFixed(2)} MB` : '';
            return `
                <div class="list-item">
                    <div class="list-item-content">
                        <div class="list-item-title">${pack.name}</div>
                        <div class="list-item-subtitle">${pack.isDirectory ? 'Carpeta' : 'Archivo ZIP'}${size}</div>
                    </div>
                    <div class="list-item-actions">
                        <button class="list-item-button delete" onclick="deleteTexturePack('${pack.name}')" title="Eliminar">🗑️</button>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        const texturepacksList = document.getElementById('texturepacks-list');
        if (texturepacksList) {
            texturepacksList.innerHTML = '<div class="empty-state">Error al cargar texture packs</div>';
        }
    }
}

async function refreshTexturePacksList() {
    await loadTexturePacksList();
}

// Procesar carpeta de texture pack (copia toda la carpeta completa)
async function processTexturePackFolder(folderPath) {
    try {
        showProgress(true);
        updateStatus('Copiando carpeta de texture pack...', 'green');
        
        const resourcepacksDir = await getResourcePacksDirectory(versionFixed || '1.20.1-forge');
        await window.electronAPI.createDirectory(resourcepacksDir);
        
        // Obtener nombre de la carpeta
        const folderName = folderPath.split(/[\\/]/).filter(p => p).pop();
        const destPath = `${resourcepacksDir}/${folderName}`;
        
        // Verificar si ya existe
        try {
            const checkResult = await window.electronAPI.readDirectory(destPath);
            if (checkResult.success) {
                // Ya existe, agregar número
                let counter = 1;
                let finalDestPath = `${destPath}_${counter}`;
                while (true) {
                    try {
                        const check = await window.electronAPI.readDirectory(finalDestPath);
                        if (!check.success) break;
                        counter++;
                        finalDestPath = `${destPath}_${counter}`;
                    } catch (err) {
                        // No existe, usar este nombre
                        break;
                    }
                }
                const result = await window.electronAPI.copyDirectory(folderPath, finalDestPath);
                if (result.success) {
                    updateStatus('Texture pack instalado', 'green');
                    await loadTexturePacksList();
                } else {
                    throw new Error(result.error || 'Error al copiar carpeta');
                }
            } else {
                // No existe, copiar normalmente
                const result = await window.electronAPI.copyDirectory(folderPath, destPath);
                if (result.success) {
                    updateStatus('Texture pack instalado', 'green');
                    await loadTexturePacksList();
                } else {
                    throw new Error(result.error || 'Error al copiar carpeta');
                }
            }
        } catch (e) {
            // No existe, copiar normalmente
            const result = await window.electronAPI.copyDirectory(folderPath, destPath);
            if (result.success) {
                updateStatus('Texture pack instalado', 'green');
                await loadTexturePacksList();
            } else {
                throw new Error(result.error || 'Error al copiar carpeta');
            }
        }
        
        showProgress(false);
    } catch (error) {
        updateStatus('Error', 'red');
        showErrorAlert(`Error al procesar carpeta: ${error.message}`);
        showProgress(false);
    }
}

// Procesar archivo de texture pack (ZIP - copiar tal cual, sin extraer)
async function processTexturePackFile(filePath) {
    if (!filePath) return;
    
    try {
        showProgress(true);
        updateStatus('Instalando texture pack...', 'green');
        
        const resourcepacksDir = await getResourcePacksDirectory(versionFixed || '1.20.1-forge');
        await window.electronAPI.createDirectory(resourcepacksDir);
        
        // Detectar extensión del archivo
        const fileExtension = filePath.toLowerCase().split('.').pop();
        
        if (fileExtension === 'zip') {
            // Si es .zip, copiar directamente (sin extraer)
            const fileName = filePath.split(/[\\/]/).pop();
            const destPath = `${resourcepacksDir}/${fileName}`;
            
            // Verificar si ya existe intentando leerlo
            let finalDestPath = destPath;
            try {
                const checkResult = await window.electronAPI.readFile(destPath);
                if (checkResult.success) {
                    // Ya existe, agregar número
                    console.log('Archivo ya existe, agregando número');
                    let counter = 1;
                    const nameWithoutExt = fileName.replace(/\.zip$/i, '');
                    finalDestPath = `${resourcepacksDir}/${nameWithoutExt}_${counter}.zip`;
                    while (true) {
                        try {
                            const check = await window.electronAPI.readFile(finalDestPath);
                            if (!check.success) break;
                            counter++;
                            finalDestPath = `${resourcepacksDir}/${nameWithoutExt}_${counter}.zip`;
                        } catch (err) {
                            // No existe, usar este nombre
                            break;
                        }
                    }
                }
            } catch (e) {
                // No existe, usar el nombre original
                console.log('Archivo no existe, usando nombre original');
            }
            
            // Copiar el archivo
            console.log(`Copiando de ${filePath} a ${finalDestPath}`);
            const result = await window.electronAPI.copyFile(filePath, finalDestPath);
            if (result.success) {
                updateStatus('Texture pack instalado', 'green');
                await loadTexturePacksList();
            } else {
                throw new Error(result.error || 'Error al copiar archivo');
            }
        } else {
            throw new Error('Formato de archivo no soportado. Solo se permiten archivos .zip o carpetas');
        }
        
        showProgress(false);
    } catch (error) {
        updateStatus('Error', 'red');
        showErrorAlert(`Error al instalar texture pack: ${error.message}`);
        showProgress(false);
    }
}

// Agregar texture pack (detecta .zip o carpeta automáticamente)
async function addTexturePack() {
    try {
        const filePath = await window.electronAPI.selectFile({
            title: 'Seleccionar Texture Pack (ZIP o carpeta)',
            filters: [
                { name: 'Archivos ZIP', extensions: ['zip'] },
                { name: 'Todos los archivos', extensions: ['*'] }
            ]
        });
        
        if (!filePath) return;
        
        console.log('Texture pack seleccionado:', filePath);
        
        // Verificar si es carpeta o archivo
        try {
            const dirResult = await window.electronAPI.readDirectory(filePath);
            if (dirResult.success && dirResult.items !== undefined) {
                // Es una carpeta
                console.log('Detectado como carpeta');
                await processTexturePackFolder(filePath);
                return;
            }
        } catch (dirError) {
            // No es una carpeta, continuar como archivo
            console.log('No es carpeta, procesando como archivo');
        }
        
        // Es un archivo
        await processTexturePackFile(filePath);
    } catch (error) {
        console.error('Error en addTexturePack:', error);
        updateStatus('Error', 'red');
        showErrorAlert(`Error al seleccionar texture pack: ${error.message}`);
    }
}

async function installTexturePack() {
    // Mantener por compatibilidad, pero usar addTexturePack
    await addTexturePack();
}

// Configurar drag and drop para texture packs
function setupTexturePacksDragAndDrop() {
    const texturePacksDropArea = document.getElementById('texturepacks-drop-area');
    if (!texturePacksDropArea) return;
    
    // Prevenir comportamientos por defecto
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        texturePacksDropArea.addEventListener(eventName, preventDefaults, false);
        document.body.addEventListener(eventName, preventDefaults, false);
    });
    
    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }
    
    // Efectos visuales al arrastrar
    ['dragenter', 'dragover'].forEach(eventName => {
        texturePacksDropArea.addEventListener(eventName, () => {
            texturePacksDropArea.classList.add('drag-over');
        }, false);
    });
    
    ['dragleave', 'drop'].forEach(eventName => {
        texturePacksDropArea.addEventListener(eventName, () => {
            texturePacksDropArea.classList.remove('drag-over');
        }, false);
    });
    
    // Manejar drop
    texturePacksDropArea.addEventListener('drop', async (e) => {
        const files = Array.from(e.dataTransfer.files);
        
        if (files.length === 0) {
            return;
        }
        
        // Procesar cada elemento arrastrado
        for (const file of files) {
            const filePath = file.path;
            if (!filePath) continue;
            
            const fileName = file.name.toLowerCase();
            const hasExtension = fileName.endsWith('.zip');
            
            // Si tiene extensión .zip, tratar como archivo ZIP
            if (hasExtension) {
                await processTexturePackFile(filePath);
            } else {
                // Si no tiene extensión .zip, intentar como carpeta
                try {
                    const dirResult = await window.electronAPI.readDirectory(filePath);
                    if (dirResult.success && dirResult.items) {
                        // Es una carpeta, copiar toda la carpeta
                        await processTexturePackFolder(filePath);
                    } else {
                        console.log(`Ignorando: ${filePath} - no es carpeta ni archivo ZIP válido`);
                    }
                } catch (error) {
                    // Si falla al leer como directorio, podría ser un archivo sin extensión
                    // Intentar como carpeta de todas formas (por si acaso)
                    try {
                        await processTexturePackFolder(filePath);
                    } catch (e) {
                        console.log(`No se pudo procesar: ${filePath}`);
                    }
                }
            }
        }
    }, false);
}

async function deleteTexturePack(packName) {
    const confirm = await showConfirmModal(`¿Eliminar "${packName}"?`);
    
    if (confirm) {
        try {
            const resourcepacksDir = await getResourcePacksDirectory(versionFixed || '1.20.1-forge');
            const packPath = `${resourcepacksDir}/${packName}`;
            const result = await window.electronAPI.deleteFile(packPath);
            
            if (result.success) {
                await loadTexturePacksList();
                updateStatus('Texture pack eliminado', 'green');
            } else {
                throw new Error(result.error || 'Error al eliminar');
            }
        } catch (error) {
            showErrorAlert(`Error al eliminar texture pack: ${error.message}`);
        }
    }
}

async function openTexturePacksFolder() {
    const resourcepacksDir = './minecraft_launcher/resourcepacks';
    const result = await window.electronAPI.openFolder(resourcepacksDir);
    if (!result.success) {
        showErrorAlert(`No se pudo abrir la carpeta: ${result.error || 'Error desconocido'}`);
    }
}

// Cargar lista de perfiles
function loadProfilesList() {
    try {
        const profilesList = document.getElementById('profiles-list');
        if (!profilesList) return;
        
        if (!config.profiles) {
            config.profiles = {};
        }
        
        const profiles = Object.keys(config.profiles);
        let html = '';
        
        if (profiles.length === 0) {
            html += '<div class="empty-state">No hay perfiles. Crea uno nuevo para comenzar.</div>';
        }
        
        html += profiles.map(profileName => {
            const profile = config.profiles[profileName];
            const isCurrent = profileName === config.current_profile;
            const isDiscord = profile.is_discord || profile.discord_id;
            const discordBadge = isDiscord ? '<span style="color: #5865F2; font-size: 10px; margin-left: 6px;">🔵 Discord</span>' : '';
            const colorBadge = profile.color && !isDiscord ? `<span style="display: inline-block; width: 12px; height: 12px; background: ${profile.color}; border-radius: 50%; margin-left: 6px; vertical-align: middle;"></span>` : '';
            const descriptionText = profile.description ? `<div class="list-item-subtitle" style="font-size: 11px; color: var(--texto-secundario); margin-top: 4px;">${profile.description}</div>` : '';
            return `
                <div class="list-item ${isCurrent ? 'active' : ''}" data-profile-name="${profileName}" ondblclick="switchProfile('${profileName}')">
                    <div class="list-item-content">
                        <div class="list-item-title">${profileName.replace('Discord - ', '')}${discordBadge}${colorBadge} ${isCurrent ? '• Actual' : ''}</div>
                        <div class="list-item-subtitle">${profile.username || 'Player'}</div>
                        ${descriptionText}
                    </div>
                    <div class="list-item-actions">
                        <button class="list-item-button" onclick="switchProfile('${profileName}')" title="Usar este perfil">✓</button>
                        ${isDiscord ? '' : '<button class="list-item-button" onclick="editProfileInline(\'' + profileName + '\')" title="Editar">✏️</button>'}
                        <button class="list-item-button delete" onclick="showDeleteProfileConfirmation('${profileName}')" title="Eliminar">🗑️</button>
                    </div>
                </div>
            `;
        }).join('');
        
        profilesList.innerHTML = html;
    } catch (error) {
        console.error('Error al cargar perfiles:', error);
    }
}

function addProfile() {
    // Mostrar modal de creación de perfil
    const modal = document.getElementById('add-profile-modal');
    if (modal) {
        // Limpiar campos
        const nameInput = document.getElementById('profile-name-input');
        const usernameInput = document.getElementById('profile-username-input');
        const avatarInput = document.getElementById('profile-avatar-input');
        const colorInput = document.getElementById('profile-color-input');
        const colorTextInput = document.getElementById('profile-color-text');
        const descriptionInput = document.getElementById('profile-description-input');
        const setCurrentCheck = document.getElementById('profile-set-current');
        
        if (nameInput) nameInput.value = '';
        if (usernameInput) usernameInput.value = config.username || 'Player';
        if (avatarInput) avatarInput.value = '';
        if (colorInput) colorInput.value = '#5865F2';
        if (colorTextInput) colorTextInput.value = '#5865F2';
        if (descriptionInput) descriptionInput.value = '';
        if (setCurrentCheck) setCurrentCheck.checked = true;
        
        // Sincronizar color picker con input de texto
        if (colorInput && colorTextInput) {
            // Remover listeners anteriores si existen
            const newColorInput = colorInput.cloneNode(true);
            colorInput.parentNode.replaceChild(newColorInput, colorInput);
            const newColorTextInput = colorTextInput.cloneNode(true);
            colorTextInput.parentNode.replaceChild(newColorTextInput, colorTextInput);
            
            // Agregar nuevos listeners
            newColorInput.addEventListener('input', (e) => {
                document.getElementById('profile-color-text').value = e.target.value;
            });
            newColorTextInput.addEventListener('input', (e) => {
                const color = e.target.value;
                if (/^#[0-9A-F]{6}$/i.test(color)) {
                    document.getElementById('profile-color-input').value = color;
                }
            });
        }
        
        // Mostrar modal
        modal.classList.add('show');
        
        // Enfocar el primer campo
        setTimeout(() => {
            if (nameInput) nameInput.focus();
        }, 100);
    }
}

async function confirmAddProfile() {
    const modal = document.getElementById('add-profile-modal');
    const nameInput = document.getElementById('profile-name-input');
    const usernameInput = document.getElementById('profile-username-input');
    const avatarInput = document.getElementById('profile-avatar-input');
    const colorInput = document.getElementById('profile-color-input');
    const colorTextInput = document.getElementById('profile-color-text');
    const descriptionInput = document.getElementById('profile-description-input');
    const setCurrentCheck = document.getElementById('profile-set-current');
    
    if (!nameInput || !usernameInput) return;
    
    const name = nameInput.value.trim();
    const username = usernameInput.value.trim();
    const avatar = avatarInput.value.trim();
    const color = colorInput.value || '#5865F2';
    const description = descriptionInput.value.trim();
    const setCurrent = setCurrentCheck ? setCurrentCheck.checked : true;
    
    // Validaciones
    if (!name) {
        showErrorAlert('El nombre del perfil es requerido');
        nameInput.focus();
        return;
    }
    
    if (!username) {
        showErrorAlert('El nombre de usuario es requerido');
        usernameInput.focus();
        return;
    }
    
    // Verificar que no exista ya
    if (config.profiles && config.profiles[name]) {
        showErrorAlert('Ya existe un perfil con ese nombre');
        nameInput.focus();
        return;
    }
    
    // Validar URL del avatar si se proporciona
    if (avatar && !isValidUrl(avatar)) {
        showErrorAlert('La URL del avatar no es válida');
        avatarInput.focus();
        return;
    }
    
    // Crear el nuevo perfil
    if (!config.profiles) {
        config.profiles = {};
    }
    
    config.profiles[name] = { 
        username: username,
        avatar: avatar || null,
        color: color,
        description: description || null,
        created_at: new Date().toISOString()
    };
    
    // Establecer como perfil actual si está marcado o si no hay perfil seleccionado
    if (setCurrent || !config.current_profile) {
        config.current_profile = name;
        config.username = username;
        const usernameEntry = document.getElementById('username-entry');
        if (usernameEntry) {
            usernameEntry.value = username;
        }
    }
    
    // Cerrar modal
    if (modal) {
        modal.classList.remove('show');
    }
    
    await window.electronAPI.saveConfig(config);
    loadProfilesList();
    updateProfileAvatar();
    updateStatus(`Perfil "${name}" creado`, 'green');
}

// Función auxiliar para validar URLs
function isValidUrl(string) {
    try {
        const url = new URL(string);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (_) {
        return false;
    }
}

function cancelAddProfile() {
    const modal = document.getElementById('add-profile-modal');
    if (modal) {
        modal.classList.remove('show');
    }
}

// Actualizar avatar del perfil en el icono
function updateProfileAvatar() {
    const avatarImg = document.getElementById('profile-avatar');
    const profileIcon = document.getElementById('profile-icon-button');
    
    if (!avatarImg || !profileIcon) return;
    
    const currentProfileName = config.current_profile;
    const currentProfile = config.profiles && currentProfileName && config.profiles[currentProfileName];
    
    if (currentProfile && currentProfile.avatar) {
        avatarImg.src = currentProfile.avatar;
        avatarImg.classList.add('has-image');
        profileIcon.classList.add('has-avatar');
    } else {
        avatarImg.src = '';
        avatarImg.classList.remove('has-image');
        profileIcon.classList.remove('has-avatar');
    }
}

async function switchProfile(profileName) {
    if (config.profiles[profileName]) {
        config.current_profile = profileName;
        config.username = config.profiles[profileName].username;
        document.getElementById('username-entry').value = config.username;
        await window.electronAPI.saveConfig(config);
        loadProfilesList();
        updateProfileAvatar();
        updateStatus(`Perfil cambiado a "${profileName}"`, 'green');
    }
}

function editProfileInline(profileName) {
    if (!config.profiles || !config.profiles[profileName]) {
        showErrorAlert('Perfil no encontrado');
        return;
    }
    
    const profile = config.profiles[profileName];
    
    // No permitir editar perfiles de Discord desde aquí
    if (profile.is_discord || profile.discord_id) {
        showErrorAlert('Los perfiles de Discord no se pueden editar manualmente');
        return;
    }
    
    // Mostrar modal de edición
    const modal = document.getElementById('edit-profile-modal');
    if (modal) {
        // Guardar el nombre del perfil que se está editando
        modal.dataset.editingProfile = profileName;
        
        // Cargar datos del perfil en el modal
        const nameInput = document.getElementById('edit-profile-name-input');
        const usernameInput = document.getElementById('edit-profile-username-input');
        const avatarInput = document.getElementById('edit-profile-avatar-input');
        const colorInput = document.getElementById('edit-profile-color-input');
        const colorTextInput = document.getElementById('edit-profile-color-text');
        const descriptionInput = document.getElementById('edit-profile-description-input');
        
        if (nameInput) nameInput.value = profileName;
        if (usernameInput) usernameInput.value = profile.username || 'Player';
        if (avatarInput) avatarInput.value = profile.avatar || '';
        if (colorInput) colorInput.value = profile.color || '#5865F2';
        if (colorTextInput) colorTextInput.value = profile.color || '#5865F2';
        if (descriptionInput) descriptionInput.value = profile.description || '';
        
        // Sincronizar color picker con input de texto
        if (colorInput && colorTextInput) {
            // Remover listeners anteriores si existen
            const newColorInput = colorInput.cloneNode(true);
            colorInput.parentNode.replaceChild(newColorInput, colorInput);
            const newColorTextInput = colorTextInput.cloneNode(true);
            colorTextInput.parentNode.replaceChild(newColorTextInput, colorTextInput);
            
            // Agregar nuevos listeners
            newColorInput.addEventListener('input', (e) => {
                document.getElementById('edit-profile-color-text').value = e.target.value;
            });
            newColorTextInput.addEventListener('input', (e) => {
                const color = e.target.value;
                if (/^#[0-9A-F]{6}$/i.test(color)) {
                    document.getElementById('edit-profile-color-input').value = color;
                }
            });
        }
        
        // Mostrar modal
        modal.classList.add('show');
        
        // Enfocar el primer campo editable
        setTimeout(() => {
            if (usernameInput) usernameInput.focus();
        }, 100);
    }
}

async function confirmEditProfile() {
    const modal = document.getElementById('edit-profile-modal');
    if (!modal || !modal.dataset.editingProfile) return;
    
    const profileName = modal.dataset.editingProfile;
    const usernameInput = document.getElementById('edit-profile-username-input');
    const avatarInput = document.getElementById('edit-profile-avatar-input');
    const colorInput = document.getElementById('edit-profile-color-input');
    const descriptionInput = document.getElementById('edit-profile-description-input');
    
    if (!usernameInput) return;
    
    const username = usernameInput.value.trim();
    const avatar = avatarInput.value.trim();
    const color = colorInput ? colorInput.value : '#5865F2';
    const description = descriptionInput ? descriptionInput.value.trim() : '';
    
    // Validaciones
    if (!username) {
        showErrorAlert('El nombre de usuario es requerido');
        usernameInput.focus();
        return;
    }
    
    // Validar URL del avatar si se proporciona
    if (avatar && !isValidUrl(avatar)) {
        showErrorAlert('La URL del avatar no es válida');
        avatarInput.focus();
        return;
    }
    
    // Actualizar el perfil
    if (!config.profiles[profileName]) {
        showErrorAlert('Perfil no encontrado');
        return;
    }
    
    config.profiles[profileName].username = username;
    config.profiles[profileName].avatar = avatar || null;
    config.profiles[profileName].color = color;
    config.profiles[profileName].description = description || null;
    
    // Si es el perfil actual, actualizar también el username en la configuración
    if (profileName === config.current_profile) {
        config.username = username;
        const usernameEntry = document.getElementById('username-entry');
        if (usernameEntry) {
            usernameEntry.value = username;
        }
        updateProfileAvatar();
    }
    
    // Cerrar modal
    modal.classList.remove('show');
    delete modal.dataset.editingProfile;
    
    await window.electronAPI.saveConfig(config);
    loadProfilesList();
    updateProfileAvatar();
    updateStatus('Perfil actualizado', 'green');
}

function cancelEditProfile() {
    const modal = document.getElementById('edit-profile-modal');
    if (modal) {
        modal.classList.remove('show');
        delete modal.dataset.editingProfile;
    }
}

// Mantener función editProfile para compatibilidad (pero ahora usa inline)
async function editProfile(profileName) {
    editProfileInline(profileName);
}

function showDeleteProfileConfirmation(profileName) {
    const profileItem = document.querySelector(`[data-profile-name="${profileName}"]`);
    if (!profileItem) return;
    
    const actionsDiv = profileItem.querySelector('.list-item-actions');
    if (!actionsDiv) return;
    
    // Reemplazar botones con botones de confirmación
    const escapedProfileName = profileName.replace(/'/g, "\\'");
    actionsDiv.innerHTML = `
        <button class="list-item-button confirm-delete" onclick="confirmDeleteProfile('${escapedProfileName}')" title="Confirmar">✓</button>
        <button class="list-item-button cancel-delete" onclick="cancelDeleteProfile('${escapedProfileName}')" title="Cancelar">✕</button>
    `;
    
    // Marcar el item como en modo confirmación
    profileItem.classList.add('delete-confirming');
}

function cancelDeleteProfile(profileName) {
    const profileItem = document.querySelector(`[data-profile-name="${profileName}"]`);
    if (!profileItem) return;
    
    const actionsDiv = profileItem.querySelector('.list-item-actions');
    if (actionsDiv) {
        // Restaurar los botones originales
        const escapedProfileName = profileName.replace(/'/g, "\\'");
        actionsDiv.innerHTML = `
            <button class="list-item-button" onclick="switchProfile('${escapedProfileName}')" title="Usar este perfil">✓</button>
            <button class="list-item-button" onclick="editProfileInline('${escapedProfileName}')" title="Editar">✏️</button>
            <button class="list-item-button delete" onclick="showDeleteProfileConfirmation('${escapedProfileName}')" title="Eliminar">🗑️</button>
        `;
    }
    
    profileItem.classList.remove('delete-confirming');
}

async function confirmDeleteProfile(profileName) {
    if (!config.profiles || !config.profiles[profileName]) {
        showErrorAlert('Perfil no encontrado');
        return;
    }
    
    delete config.profiles[profileName];
    
    // Si era el perfil actual, limpiar la selección
    if (config.current_profile === profileName) {
        config.current_profile = null;
        config.username = '';
        const usernameEntry = document.getElementById('username-entry');
        if (usernameEntry) {
            usernameEntry.value = '';
        }
        updateProfileAvatar();
    }
    
    // Si no quedan perfiles, limpiar todo
    const remainingProfiles = Object.keys(config.profiles);
    if (remainingProfiles.length === 0) {
        config.current_profile = null;
        config.username = '';
        const usernameEntry = document.getElementById('username-entry');
        if (usernameEntry) {
            usernameEntry.value = '';
        }
        updateProfileAvatar();
    }
    
    await window.electronAPI.saveConfig(config);
    loadProfilesList();
    updateStatus('Perfil eliminado', 'green');
}

// Mantener función deleteProfile para compatibilidad
async function deleteProfile(profileName) {
    showDeleteProfileConfirmation(profileName);
}

// Gestión de perfiles (legacy - mantener por compatibilidad)
async function manageProfiles() {
    try {
        if (!config.profiles) {
            config.profiles = {};
        }
        
        const profiles = Object.keys(config.profiles);
        let message = `Perfiles disponibles (${profiles.length}):\n\n`;
        profiles.forEach((profile, index) => {
            const isCurrent = profile === config.current_profile ? ' (actual)' : '';
            const username = config.profiles[profile].username || 'Player';
            message += `${index + 1}. ${profile} - ${username}${isCurrent}\n`;
        });
        
        const action = await window.electronAPI.showMessageBox({
            type: 'question',
            title: 'Gestionar Perfiles',
            message: message + '\n¿Qué deseas hacer?',
            buttons: ['Crear Nuevo', 'Cambiar Perfil', 'Editar', 'Eliminar', 'Cancelar']
        });
        
        if (action === 0) {
            // Crear nuevo perfil
            const name = prompt('Nombre del nuevo perfil:');
            if (name && name.trim()) {
                const username = prompt('Nombre de usuario:', config.username || 'Player');
                if (!config.profiles[name.trim()]) {
                    config.profiles[name.trim()] = { username: username || 'Player' };
                    await window.electronAPI.saveConfig(config);
                    await window.electronAPI.showMessageBox({
                        type: 'info',
                        title: 'Éxito',
                        message: `Perfil "${name.trim()}" creado`
                    });
                } else {
                    showErrorAlert('Ya existe un perfil con ese nombre');
                }
            }
        } else if (action === 1) {
            // Cambiar perfil
            if (profiles.length > 1) {
                let options = profiles.map((p, i) => `${i + 1}. ${p}`).join('\n');
                const choice = prompt(`Seleccionar perfil:\n${options}`);
                if (choice) {
                    const index = parseInt(choice) - 1;
                    if (index >= 0 && index < profiles.length) {
                        config.current_profile = profiles[index];
                        config.username = config.profiles[profiles[index]].username;
                        document.getElementById('username-entry').value = config.username;
                        await window.electronAPI.saveConfig(config);
                        await window.electronAPI.showMessageBox({
                            type: 'info',
                            title: 'Éxito',
                            message: `Perfil cambiado a "${profiles[index]}"`
                        });
                    }
                }
            } else {
    await window.electronAPI.showMessageBox({
        type: 'info',
        title: 'Info',
                    message: 'Solo hay un perfil disponible'
                });
            }
        } else if (action === 2) {
            // Editar perfil
            let options = profiles.map((p, i) => `${i + 1}. ${p}`).join('\n');
            const choice = prompt(`Seleccionar perfil a editar:\n${options}`);
            if (choice) {
                const index = parseInt(choice) - 1;
                if (index >= 0 && index < profiles.length) {
                    const profileName = profiles[index];
                    const newUsername = prompt('Nuevo nombre de usuario:', config.profiles[profileName].username);
                    if (newUsername) {
                        config.profiles[profileName].username = newUsername;
                        if (profileName === config.current_profile) {
                            config.username = newUsername;
                            document.getElementById('username-entry').value = newUsername;
                        }
                        await window.electronAPI.saveConfig(config);
                        await window.electronAPI.showMessageBox({
                            type: 'info',
                            title: 'Éxito',
                            message: `Perfil "${profileName}" actualizado`
                        });
                    }
                }
            }
        } else if (action === 3) {
            // Eliminar perfil
            if (profiles.length === 0) {
                await window.electronAPI.showMessageBox({
                    type: 'warning',
                    title: 'Advertencia',
                    message: 'No hay perfiles para eliminar'
                });
                return;
            }
            
            let options = profiles.map((p, i) => `${i + 1}. ${p}`).join('\n');
            const choice = prompt(`Seleccionar perfil a eliminar:\n${options}`);
            if (choice) {
                const index = parseInt(choice) - 1;
                if (index >= 0 && index < profiles.length) {
                    const profileName = profiles[index];
                    
                    const confirm = await window.electronAPI.showMessageBox({
                        type: 'warning',
                        title: 'Confirmar',
                        message: `¿Eliminar el perfil "${profileName}"?`,
                        buttons: ['Sí', 'No']
                    });
                    
                    if (confirm === 0) {
                        delete config.profiles[profileName];
                        
                        // Si era el perfil actual, limpiar la selección
                        if (config.current_profile === profileName) {
                            config.current_profile = null;
                            config.username = '';
                            const usernameEntry = document.getElementById('username-entry');
                            if (usernameEntry) {
                                usernameEntry.value = '';
                            }
                        }
                        
                        await window.electronAPI.saveConfig(config);
                        await window.electronAPI.showMessageBox({
                            type: 'info',
                            title: 'Éxito',
                            message: `Perfil "${profileName}" eliminado`
                        });
                    }
                }
            }
        }
    } catch (error) {
        showErrorAlert(`Error al gestionar perfiles: ${error.message}`);
    }
}

// Cargar lista de servidores
function loadServersList() {
    try {
        const serversList = document.getElementById('servers-list');
        if (!serversList) return;
        
        if (!config.servers) {
            config.servers = [];
        }
        
        const servers = config.servers || [];
        
        if (servers.length === 0) {
            serversList.innerHTML = '<div class="empty-state">No hay servidores guardados</div>';
            return;
        }
        
        serversList.innerHTML = servers.map((server, index) => `
            <div class="list-item">
                <div class="list-item-content">
                    <div class="list-item-title">${server.name || 'Sin nombre'}</div>
                    <div class="list-item-subtitle">${server.ip || 'Sin IP'}</div>
                </div>
                <div class="list-item-actions">
                    <button class="list-item-button" onclick="editServer(${index})" title="Editar">✏️</button>
                    <button class="list-item-button delete" onclick="deleteServer(${index})" title="Eliminar">🗑️</button>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error al cargar servidores:', error);
    }
}

async function addServer() {
    const name = prompt('Nombre del servidor:');
    if (name && name.trim()) {
        const ip = prompt('IP del servidor (ej: mc.server.com:25565):');
        if (ip && ip.trim()) {
            if (!config.servers) config.servers = [];
            config.servers.push({
                name: name.trim(),
                ip: ip.trim()
            });
            await window.electronAPI.saveConfig(config);
            loadServersList();
            updateStatus('Servidor agregado', 'green');
        }
    }
}

async function editServer(index) {
    if (!config.servers || !config.servers[index]) return;
    
    const server = config.servers[index];
    const newName = prompt('Nuevo nombre:', server.name);
    const newIp = prompt('Nueva IP:', server.ip);
    
    if (newName && newIp) {
        config.servers[index].name = newName.trim();
        config.servers[index].ip = newIp.trim();
        await window.electronAPI.saveConfig(config);
        loadServersList();
        updateStatus('Servidor actualizado', 'green');
    }
}

async function deleteServer(index) {
    if (!config.servers || !config.servers[index]) return;
    
    const confirm = await showConfirmModal(`¿Eliminar el servidor "${config.servers[index].name}"?`);
    
    if (confirm) {
        config.servers.splice(index, 1);
        await window.electronAPI.saveConfig(config);
        loadServersList();
        updateStatus('Servidor eliminado', 'green');
    }
}

// Gestión de servidores (legacy - mantener por compatibilidad)
async function manageServers() {
    try {
        if (!config.servers) {
            config.servers = [];
        }
        
        const servers = config.servers || [];
        let message = `Servidores guardados (${servers.length}):\n\n`;
        
        if (servers.length === 0) {
            message += 'No hay servidores guardados\n';
        } else {
            servers.forEach((server, index) => {
                message += `${index + 1}. ${server.name || 'Sin nombre'} - ${server.ip || 'Sin IP'}\n`;
            });
        }
        
        const action = await window.electronAPI.showMessageBox({
            type: 'question',
            title: 'Gestionar Servidores',
            message: message + '\n¿Qué deseas hacer?',
            buttons: ['Agregar', 'Editar', 'Eliminar', 'Cancelar']
        });
        
        if (action === 0) {
            // Agregar servidor
            const name = prompt('Nombre del servidor:');
            if (name && name.trim()) {
                const ip = prompt('IP del servidor (ej: mc.server.com:25565):');
                if (ip && ip.trim()) {
                    config.servers.push({
                        name: name.trim(),
                        ip: ip.trim()
                    });
                    await window.electronAPI.saveConfig(config);
                    await window.electronAPI.showMessageBox({
                        type: 'info',
                        title: 'Éxito',
                        message: `Servidor "${name.trim()}" agregado`
                    });
                }
            }
        } else if (action === 1) {
            // Editar servidor
            if (servers.length === 0) {
    await window.electronAPI.showMessageBox({
        type: 'info',
        title: 'Info',
                    message: 'No hay servidores para editar'
                });
                return;
            }
            
            let options = servers.map((s, i) => `${i + 1}. ${s.name || 'Sin nombre'}`).join('\n');
            const choice = prompt(`Seleccionar servidor a editar:\n${options}`);
            if (choice) {
                const index = parseInt(choice) - 1;
                if (index >= 0 && index < servers.length) {
                    const newName = prompt('Nuevo nombre:', servers[index].name);
                    const newIp = prompt('Nueva IP:', servers[index].ip);
                    if (newName && newIp) {
                        servers[index].name = newName.trim();
                        servers[index].ip = newIp.trim();
                        await window.electronAPI.saveConfig(config);
                        await window.electronAPI.showMessageBox({
                            type: 'info',
                            title: 'Éxito',
                            message: 'Servidor actualizado'
                        });
                    }
                }
            }
        } else if (action === 2) {
            // Eliminar servidor
            if (servers.length === 0) {
    await window.electronAPI.showMessageBox({
        type: 'info',
        title: 'Info',
                    message: 'No hay servidores para eliminar'
                });
                return;
            }
            
            let options = servers.map((s, i) => `${i + 1}. ${s.name || 'Sin nombre'}`).join('\n');
            const choice = prompt(`Seleccionar servidor a eliminar:\n${options}`);
            if (choice) {
                const index = parseInt(choice) - 1;
                if (index >= 0 && index < servers.length) {
                    const confirm = await window.electronAPI.showMessageBox({
                        type: 'warning',
                        title: 'Confirmar',
                        message: `¿Eliminar el servidor "${servers[index].name}"?`,
                        buttons: ['Sí', 'No']
                    });
                    
                    if (confirm === 0) {
                        config.servers.splice(index, 1);
                        await window.electronAPI.saveConfig(config);
    await window.electronAPI.showMessageBox({
        type: 'info',
                            title: 'Éxito',
                            message: 'Servidor eliminado'
                        });
                    }
                }
            }
        }
    } catch (error) {
        showErrorAlert(`Error al gestionar servidores: ${error.message}`);
    }
}

// Cargar lista de temas
function loadThemesList() {
    try {
        const themesList = document.getElementById('themes-list');
        if (!themesList) return;
        
    const themes = [
        { 
            icon: '🌙', 
            name: 'Oscuro', 
            id: 'dark',
            description: 'Cyan/Turquesa - Clásico y moderno'
        },
        { 
            icon: '☀️', 
            name: 'Claro', 
            id: 'light',
            description: 'Verde Esmeralda - Brillante y limpio'
        },
        { 
            icon: '🔵', 
            name: 'Azul', 
            id: 'blue',
            description: 'Azul Profundo - Sereno y profesional'
        },
        { 
            icon: '🟣', 
            name: 'Morado', 
            id: 'purple',
            description: 'Púrpura Profundo - Misterioso y elegante'
        },
        { 
            icon: '🟢', 
            name: 'Verde', 
            id: 'green',
            description: 'Esmeralda Vibrante - Fresco y natural'
        },
        { 
            icon: '🔴', 
            name: 'Rojo', 
            id: 'red',
            description: 'Carmesí Intenso - Pasional y enérgico'
        },
        { 
            icon: '🟠', 
            name: 'Naranja', 
            id: 'orange',
            description: 'Cálido y Energético - Dinámico y acogedor'
        },
        { 
            icon: '🌸', 
            name: 'Rosa', 
            id: 'pink',
            description: 'Suave y Elegante - Delicado y refinado'
        },
        { 
            icon: '🔷', 
            name: 'Cian', 
            id: 'cyan',
            description: 'Eléctrico y Moderno - Vibrante y futurista'
        },
        { 
            icon: '🟡', 
            name: 'Ámbar', 
            id: 'amber',
            description: 'Dorado y Lujoso - Sofisticado y cálido'
        },
        { 
            icon: '🔵', 
            name: 'Índigo', 
            id: 'indigo',
            description: 'Profundo y Misterioso - Intenso y sereno'
        },
        { 
            icon: '🔷', 
            name: 'Teal', 
            id: 'teal',
            description: 'Verde Azulado Sereno - Equilibrado y calmante'
        },
        { 
            icon: '🌲', 
            name: 'Bosque', 
            id: 'forest',
            description: 'Verde Oscuro Natural - Orgánico y relajante'
        },
        { 
            icon: '🌊', 
            name: 'Océano', 
            id: 'ocean',
            description: 'Azul Profundo Oceánico - Tranquilo y profundo'
        },
        { 
            icon: '🌅', 
            name: 'Atardecer', 
            id: 'sunset',
            description: 'Naranja-Rosa Cálido - Cálido y acogedor'
        },
        { 
            icon: '🌙', 
            name: 'Medianoche', 
            id: 'midnight',
            description: 'Azul Oscuro Profundo - Oscuro y sofisticado'
        },
        { 
            icon: '💎', 
            name: 'Esmeralda', 
            id: 'emerald',
            description: 'Verde Brillante Precioso - Lujoso y vibrante'
        },
        { 
            icon: '❤️', 
            name: 'Carmesí', 
            id: 'crimson',
            description: 'Rojo Intenso y Pasional - Fuerte y apasionado'
        },
        { 
            icon: '💜', 
            name: 'Lavanda', 
            id: 'lavender',
            description: 'Púrpura Suave y Relajante - Calmante y suave'
        },
        { 
            icon: '⚡', 
            name: 'Neón', 
            id: 'neon',
            description: 'Colores Vibrantes y Modernos - Futurista y llamativo'
        }
    ];
    
        themesList.innerHTML = themes.map(theme => {
            const isActive = theme.id === currentTheme;
            return `
                <div class="theme-item ${isActive ? 'active' : ''}" onclick="switchTheme('${theme.id}')">
                    <div class="theme-item-content">
                        <div class="theme-item-icon">${theme.icon}</div>
                        <div class="theme-item-info">
                            <div class="theme-item-name">${theme.name}</div>
                            <div class="theme-item-description">${theme.description}</div>
                        </div>
                    </div>
                    ${isActive ? '<div class="theme-item-check">✓</div>' : ''}
                </div>
            `;
        }).join('');
} catch (error) {
        console.error('Error al cargar temas:', error);
    }
}

async function switchTheme(themeId) {
    config.theme = themeId;
            await window.electronAPI.saveConfig(config);
    applyTheme(themeId);
    loadThemesList();
    updateStatus('Tema cambiado', 'green');
        }

// Gestión de temas (legacy - mantener por compatibilidad)
async function manageThemes() {
    loadThemesList();
}

// Backup
let backupDirPath = null; // Variable para almacenar la ruta seleccionada

async function createBackup() {
    try {
        const dirPath = await window.electronAPI.selectDirectory({
            title: 'Seleccionar carpeta para guardar backup'
        });
        
        if (!dirPath) return;
        
        backupDirPath = dirPath;
        
        // Mostrar modal para seleccionar tipo de backup
        showBackupTypeModal();
    } catch (error) {
        showErrorAlert(`Error al seleccionar carpeta: ${error.message}`);
    }
}

// Mostrar modal de tipo de backup
function showBackupTypeModal() {
    const modal = document.getElementById('backup-type-modal');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => {
            modal.classList.add('show');
        }, 10);
    }
}

// Cerrar modal de tipo de backup
function closeBackupTypeModal() {
    const modal = document.getElementById('backup-type-modal');
    if (modal) {
        modal.classList.remove('show');
        setTimeout(() => {
            modal.style.display = 'none';
        }, 300);
    }
    backupDirPath = null;
}

// Crear backup básico (solo configuración)
async function createBackupBasic() {
    closeBackupTypeModal();
    
    if (!backupDirPath) return;
    
    try {
        showProgress(true);
        updateStatus('Creando backup básico...', 'green');
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
        const backupDir = `${backupDirPath}/backup_basic_${timestamp}`;
        await window.electronAPI.createDirectory(backupDir);
        
        // Crear archivo de metadatos del backup
        const backupMetadata = {
            version: '1.0',
            created_at: new Date().toISOString(),
            launcher_version: '1.0',
            config_version: config.version || '1.0',
            backup_type: 'basic'
        };
        const metadataPath = `${backupDir}/backup_metadata.json`;
        await window.electronAPI.writeFile(metadataPath, JSON.stringify(backupMetadata, null, 4));
        
        // Copiar solo configuración
        const configData = JSON.stringify(config, null, 4);
        const configPath = `${backupDir}/launcher_config.json`;
        await window.electronAPI.writeFile(configPath, configData);
        
        config.last_backup = new Date().toISOString();
        await window.electronAPI.saveConfig(config);
        
        showProgress(false);
        updateStatus('Backup básico creado', 'green');
        await window.electronAPI.showMessageBox({
            type: 'info',
            title: 'Backup Básico',
            message: `Backup básico creado correctamente en:\n${backupDir}\n\nIncluye:\n- Configuración del launcher\n\nNota: Este backup no incluye mods ni texture packs.`
        });
    } catch (error) {
        showProgress(false);
        updateStatus('Error', 'red');
        showErrorAlert(`Error al crear backup básico: ${error.message}`);
    } finally {
        backupDirPath = null;
    }
}

// Crear backup completo (configuración + mods + texture packs)
async function createBackupFull() {
    closeBackupTypeModal();
    
    if (!backupDirPath) return;
    
    try {
        showProgress(true);
        updateStatus('Creando backup completo...', 'green');
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
        const backupDir = `${backupDirPath}/backup_full_${timestamp}`;
        await window.electronAPI.createDirectory(backupDir);
        
        // Crear archivo de metadatos del backup
        const backupMetadata = {
            version: '1.0',
            created_at: new Date().toISOString(),
            launcher_version: '1.0',
            config_version: config.version || '1.0',
            backup_type: 'full'
        };
        const metadataPath = `${backupDir}/backup_metadata.json`;
        await window.electronAPI.writeFile(metadataPath, JSON.stringify(backupMetadata, null, 4));
        
        // Copiar configuración
        const configData = JSON.stringify(config, null, 4);
        const configPath = `${backupDir}/launcher_config.json`;
        await window.electronAPI.writeFile(configPath, configData);
        
        // Obtener todas las versiones instaladas
        const installedVersions = await window.electronAPI.getInstalledVersions();
        
        // Copiar mods de todas las versiones instaladas
        const versionsBackupDir = `${backupDir}/versions`;
        await window.electronAPI.createDirectory(versionsBackupDir);
        
        for (const version of installedVersions) {
            try {
                // Buscar el perfil correspondiente
                let profileId = null;
                for (const [key, value] of Object.entries(availableVersions)) {
                    if (version.id.toLowerCase().includes(value.id.toLowerCase().split('-')[0])) {
                        profileId = key;
                        break;
                    }
                }
                
                if (!profileId) {
                    // Si no encontramos un perfil, usar el ID directamente
                    profileId = version.id.split('-forge')[0] + '-forge';
                }
                
                const modsDirResult = await window.electronAPI.getModsDirectory(profileId);
                if (modsDirResult.success) {
                    const modsDir = modsDirResult.modsDir;
                    const modsResult = await window.electronAPI.listFiles(modsDir, '.jar');
                    
                    if (modsResult.success && modsResult.files && modsResult.files.length > 0) {
                        const versionBackupDir = `${versionsBackupDir}/${version.id}`;
                        await window.electronAPI.createDirectory(versionBackupDir);
                        const backupModsDir = `${versionBackupDir}/mods`;
                        await window.electronAPI.createDirectory(backupModsDir);
                        
                        for (const mod of modsResult.files) {
                            try {
                                const srcPath = `${modsDir}/${mod}`;
                                const destPath = `${backupModsDir}/${mod}`;
                                await window.electronAPI.copyFile(srcPath, destPath);
                            } catch (modError) {
                                console.error(`Error al copiar mod ${mod}:`, modError);
                            }
                        }
                    }
                    
                    // Copiar texture packs si existen
                    const texturePacksDir = modsDir.replace(/[\\/]mods$/, '') + (modsDir.includes('\\') ? '\\resourcepacks' : '/resourcepacks');
                    try {
                        const texturePacksResult = await window.electronAPI.readDirectory(texturePacksDir);
                        if (texturePacksResult.success && texturePacksResult.items && texturePacksResult.items.length > 0) {
                            const versionBackupDir = `${versionsBackupDir}/${version.id}`;
                            const backupTexturePacksDir = `${versionBackupDir}/resourcepacks`;
                            await window.electronAPI.createDirectory(backupTexturePacksDir);
                            
                            for (const item of texturePacksResult.items) {
                                if (item.isDirectory || item.name.endsWith('.zip')) {
                                    try {
                                        const srcPath = `${texturePacksDir}/${item.name}`;
                                        const destPath = `${backupTexturePacksDir}/${item.name}`;
                                        if (item.isDirectory) {
                                            await window.electronAPI.copyDirectory(srcPath, destPath);
                                        } else {
                                            await window.electronAPI.copyFile(srcPath, destPath);
                                        }
                                    } catch (tpError) {
                                        console.error(`Error al copiar texture pack ${item.name}:`, tpError);
                                    }
                                }
                            }
                        }
                    } catch (e) {
                        // Texture packs directory no existe, ignorar
                    }
                }
            } catch (versionError) {
                console.error(`Error al hacer backup de versión ${version.id}:`, versionError);
            }
        }
        
        config.last_backup = new Date().toISOString();
        await window.electronAPI.saveConfig(config);
        
        showProgress(false);
        updateStatus('Backup completo creado', 'green');
        await window.electronAPI.showMessageBox({
            type: 'info',
            title: 'Backup Completo',
            message: `Backup completo creado correctamente en:\n${backupDir}\n\nIncluye:\n- Configuración del launcher\n- Mods de todas las versiones\n- Texture packs`
        });
    } catch (error) {
        showProgress(false);
        updateStatus('Error', 'red');
        showErrorAlert(`Error al crear backup completo: ${error.message}`);
    } finally {
        backupDirPath = null;
    }
}

async function restoreBackup() {
    try {
        const dirPath = await window.electronAPI.selectDirectory({
            title: 'Seleccionar carpeta del backup'
        });
        
        if (!dirPath) return;
        
        const confirm = await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Confirmar',
            message: '¿Restaurar desde este backup? Esto sobrescribirá tu configuración actual.',
            buttons: ['Sí', 'No']
        });
        
        if (confirm !== 0) return;
        
        showProgress(true);
        updateStatus('Restaurando backup...', 'green');
        
        // Restaurar configuración
        const configPath = `${dirPath}/launcher_config.json`;
        const configResult = await window.electronAPI.readFile(configPath);
        
        if (configResult.success) {
            const backupConfig = JSON.parse(configResult.data);
            
            // Restaurar mods de todas las versiones si existen
            const versionsBackupDir = `${dirPath}/versions`;
            try {
                const versionsResult = await window.electronAPI.readDirectory(versionsBackupDir);
                if (versionsResult.success && versionsResult.items) {
                    for (const versionItem of versionsResult.items) {
                        if (versionItem.isDirectory) {
                            const versionBackupDir = `${versionsBackupDir}/${versionItem.name}`;
                            
                            // Determinar el perfil correspondiente
                            let profileId = null;
                            for (const [key, value] of Object.entries(availableVersions)) {
                                if (versionItem.name.toLowerCase().includes(value.id.toLowerCase().split('-')[0])) {
                                    profileId = key;
                                    break;
                                }
                            }
                            
                            if (!profileId) {
                                profileId = versionItem.name.split('-forge')[0] + '-forge';
                            }
                            
                            // Restaurar mods
                            const backupModsDir = `${versionBackupDir}/mods`;
                            try {
                                const modsResult = await window.electronAPI.readDirectory(backupModsDir);
                                if (modsResult.success && modsResult.items) {
                                    const modsDirResult = await window.electronAPI.getModsDirectory(profileId);
                                    if (modsDirResult.success) {
                                        const modsDir = modsDirResult.modsDir;
                                        
                                        for (const item of modsResult.items) {
                                            if (!item.isDirectory && item.name.endsWith('.jar')) {
                                                try {
                                                    const srcPath = `${backupModsDir}/${item.name}`;
                                                    const destPath = `${modsDir}/${item.name}`;
                                                    await window.electronAPI.copyFile(srcPath, destPath);
                                                } catch (modError) {
                                                    console.error(`Error al restaurar mod ${item.name}:`, modError);
                                                }
                                            }
                                        }
                                    }
                                }
                            } catch (e) {
                                // No hay mods en este backup, continuar
                            }
                            
                            // Restaurar texture packs
                            const backupTexturePacksDir = `${versionBackupDir}/resourcepacks`;
                            try {
                                const texturePacksResult = await window.electronAPI.readDirectory(backupTexturePacksDir);
                                if (texturePacksResult.success && texturePacksResult.items) {
                                    const modsDirResult = await window.electronAPI.getModsDirectory(profileId);
                                    if (modsDirResult.success) {
                                        const texturePacksDir = modsDirResult.modsDir.replace(/[\\/]mods$/, '') + (modsDirResult.modsDir.includes('\\') ? '\\resourcepacks' : '/resourcepacks');
                                        await window.electronAPI.createDirectory(texturePacksDir);
                                        
                                        for (const item of texturePacksResult.items) {
                                            if (item.isDirectory || item.name.endsWith('.zip')) {
                                                try {
                                                    const srcPath = `${backupTexturePacksDir}/${item.name}`;
                                                    const destPath = `${texturePacksDir}/${item.name}`;
                                                    if (item.isDirectory) {
                                                        await window.electronAPI.copyDirectory(srcPath, destPath);
                                                    } else {
                                                        await window.electronAPI.copyFile(srcPath, destPath);
                                                    }
                                                } catch (tpError) {
                                                    console.error(`Error al restaurar texture pack ${item.name}:`, tpError);
                                                }
                                            }
                                        }
                                    }
                                }
                            } catch (e) {
                                // No hay texture packs en este backup, continuar
                            }
                        }
                    }
                }
            } catch (e) {
                // Estructura antigua de backup (solo mods en carpeta /mods)
                const backupModsDir = `${dirPath}/mods`;
                try {
                    const modsResult = await window.electronAPI.readDirectory(backupModsDir);
                    if (modsResult.success && modsResult.items) {
                        const modsDir = await getModsDirectory(versionFixed);
                        await window.electronAPI.createDirectory(modsDir);
                        
                        for (const item of modsResult.items) {
                            if (!item.isDirectory && item.name.endsWith('.jar')) {
                                try {
                                    const srcPath = `${backupModsDir}/${item.name}`;
                                    const destPath = `${modsDir}/${item.name}`;
                                    await window.electronAPI.copyFile(srcPath, destPath);
                                } catch (modError) {
                                    console.error(`Error al restaurar mod ${item.name}:`, modError);
                                }
                            }
                        }
                    }
                } catch (oldError) {
                    // No hay mods en el backup antiguo
                }
            }
            
            // Actualizar configuración (mantener algunas cosas como proceso actual)
            config.username = backupConfig.username || config.username;
            config.profiles = backupConfig.profiles || config.profiles;
            config.servers = backupConfig.servers || config.servers;
            config.ram = backupConfig.ram || config.ram;
            config.resolution = backupConfig.resolution || config.resolution;
            config.fullscreen = backupConfig.fullscreen !== undefined ? backupConfig.fullscreen : config.fullscreen;
            config.theme = backupConfig.theme || config.theme;
            config.auto_backup_enabled = backupConfig.auto_backup_enabled !== undefined ? backupConfig.auto_backup_enabled : config.auto_backup_enabled;
            config.auto_backup_interval = backupConfig.auto_backup_interval || config.auto_backup_interval;
            
            await window.electronAPI.saveConfig(config);
            await loadConfiguration();
            applyConfiguration();
            
            // Aplicar tema restaurado
            if (config.theme) {
                applyTheme(config.theme);
                loadThemesList();
            }
            
            showProgress(false);
            updateStatus('Backup restaurado', 'green');
    await window.electronAPI.showMessageBox({
        type: 'info',
                title: 'Éxito',
                message: 'Backup restaurado correctamente'
            });
        } else {
            throw new Error('No se encontró el archivo de configuración en el backup');
        }
    } catch (error) {
        showProgress(false);
        updateStatus('Error', 'red');
        showErrorAlert(`Error al restaurar backup: ${error.message}`);
    }
}

async function exportConfig() {
    try {
        const filePath = await window.electronAPI.saveFile({
            title: 'Exportar configuración',
            defaultPath: 'launcher_config_backup.json',
            filters: [
                { name: 'Archivos JSON', extensions: ['json'] },
                { name: 'Todos los archivos', extensions: ['*'] }
            ]
        });
        
        if (!filePath) return;
        
        const configData = JSON.stringify(config, null, 4);
        const result = await window.electronAPI.writeFile(filePath, configData);
        
        if (result.success) {
    await window.electronAPI.showMessageBox({
        type: 'info',
                title: 'Éxito',
                message: 'Configuración exportada correctamente'
            });
        } else {
            throw new Error(result.error || 'Error al exportar');
        }
    } catch (error) {
        showErrorAlert(`Error al exportar configuración: ${error.message}`);
    }
}

async function importConfig() {
    try {
        const filePath = await window.electronAPI.selectFile({
            title: 'Importar configuración',
            filters: [
                { name: 'Archivos JSON', extensions: ['json'] },
                { name: 'Todos los archivos', extensions: ['*'] }
            ]
        });
        
        if (!filePath) return;
        
        const confirm = await window.electronAPI.showMessageBox({
            type: 'warning',
            title: 'Confirmar',
            message: '¿Importar configuración? Esto sobrescribirá tu configuración actual.',
            buttons: ['Sí', 'No']
        });
        
        if (confirm !== 0) return;
        
        showProgress(true);
        updateStatus('Importando configuración...', 'green');
        
        const result = await window.electronAPI.readFile(filePath);
        
        if (result.success) {
            const importedConfig = JSON.parse(result.data);
            
            // Actualizar configuración
            Object.assign(config, importedConfig);
            
            await window.electronAPI.saveConfig(config);
            await loadConfiguration();
            applyConfiguration();
            
            showProgress(false);
            updateStatus('Configuración importada', 'green');
    await window.electronAPI.showMessageBox({
        type: 'info',
                title: 'Éxito',
                message: 'Configuración importada correctamente'
            });
        } else {
            throw new Error(result.error || 'Error al leer archivo');
        }
    } catch (error) {
        showProgress(false);
        updateStatus('Error', 'red');
        showErrorAlert(`Error al importar configuración: ${error.message}`);
    }
}

// Cargar secciones de información
async function loadInfoSections() {
    await loadStatisticsInfo();
    await loadSystemInfo();
    await loadLogsInfo();
}

async function loadStatisticsInfo() {
    try {
        const statsInfo = document.getElementById('statistics-info');
        if (!statsInfo) return;
        
        const totalPlaytime = formatTime(config.total_playtime || 0);
        const sessionCount = (config.session_history || []).length;
        
        statsInfo.innerHTML = `
            <h4>📊 Estadísticas</h4>
            <div class="info-item">
                <span class="info-item-label">Tiempo total de juego:</span>
                <span class="info-item-value">${totalPlaytime}</span>
            </div>
            <div class="info-item">
                <span class="info-item-label">Sesiones totales:</span>
                <span class="info-item-value">${sessionCount}</span>
            </div>
        `;
    } catch (error) {
        console.error('Error al cargar estadísticas:', error);
    }
}

async function loadSystemInfo() {
    try {
        const systemInfo = document.getElementById('system-info');
        if (!systemInfo) return;
        
        const info = await window.electronAPI.getSystemInfo();
        
        systemInfo.innerHTML = `
            <h4>💻 Información del Sistema</h4>
            <div class="info-item">
                <span class="info-item-label">Plataforma:</span>
                <span class="info-item-value">${info.platform}</span>
            </div>
            <div class="info-item">
                <span class="info-item-label">CPU:</span>
                <span class="info-item-value">${info.cpuCount} núcleos</span>
            </div>
            <div class="info-item">
                <span class="info-item-label">RAM total:</span>
                <span class="info-item-value">${(info.totalMemory / 1024 / 1024 / 1024).toFixed(1)} GB</span>
            </div>
            <div class="info-item">
                <span class="info-item-label">Java:</span>
                <span class="info-item-value">${info.javaVersion || 'No detectado'}</span>
            </div>
        `;
    } catch (error) {
        const systemInfo = document.getElementById('system-info');
        if (systemInfo) {
            systemInfo.innerHTML = '<div class="empty-state">Error al cargar información del sistema</div>';
        }
    }
}

async function loadLogsInfo() {
    try {
        const logsInfo = document.getElementById('logs-info');
        if (!logsInfo) return;
        
        const logsDir = './logs';
        const result = await window.electronAPI.readDirectory(logsDir);
        
        if (!result.success || !result.items || result.items.length === 0) {
            logsInfo.innerHTML = `
                <h4>📋 Logs</h4>
                <div class="empty-state">No hay logs disponibles</div>
            `;
            return;
        }
        
        const logFiles = result.items
            .filter(item => !item.isDirectory && (item.name.endsWith('.log') || item.name.endsWith('.txt')))
            .sort((a, b) => b.name.localeCompare(a.name))
            .slice(0, 5);
        
        if (logFiles.length === 0) {
            logsInfo.innerHTML = `
                <h4>📋 Logs</h4>
                <div class="empty-state">No hay archivos de log disponibles</div>
            `;
            return;
        }
        
        logsInfo.innerHTML = `
            <h4>📋 Logs (últimos ${logFiles.length})</h4>
            ${logFiles.map(log => {
                const size = log.size ? ` • ${(log.size / 1024).toFixed(1)} KB` : '';
                return `
                    <div class="info-item">
                        <span class="info-item-label">${log.name}</span>
                        <span class="info-item-value">${size}</span>
                    </div>
                `;
            }).join('')}
        `;
    } catch (error) {
        const logsInfo = document.getElementById('logs-info');
        if (logsInfo) {
            logsInfo.innerHTML = '<div class="empty-state">Error al cargar logs</div>';
        }
    }
}

// Información (legacy - mantener por compatibilidad)
async function showStatistics() {
    await loadStatisticsInfo();
}

async function showLogs() {
    await loadLogsInfo();
}

async function showSystemInfo() {
    await loadSystemInfo();
}

// Tracking de tiempo de juego
function startPlaytimeTracking() {
    // Verificar cada 2 segundos en lugar de cada minuto para detectar cierre más rápido
    setInterval(async () => {
        if (gameProcess) {
            try {
                const result = await window.electronAPI.checkProcess(gameProcess);
                console.log('Verificando proceso:', gameProcess, 'Running:', result.running);
                if (!result.running) {
                    // El proceso terminó
                    const sessionStart = config.session_start;
                    if (sessionStart) {
                        const start = new Date(sessionStart);
                        const duration = (Date.now() - start.getTime()) / 1000;
                        config.total_playtime = (config.total_playtime || 0) + duration;
                        
                        if (!config.session_history) {
                            config.session_history = [];
                        }
                        config.session_history.push({
                            date: new Date().toISOString(),
                            duration: duration
                        });
                        
                        // Mantener solo últimas 100 sesiones
                        if (config.session_history.length > 100) {
                            config.session_history = config.session_history.slice(-100);
                        }
                    }
                    
                    config.game_process = null;
                    config.session_start = null;
                    gameProcess = null;
                    await saveConfiguration();
                    
                    // Reactivar el botón cuando el proceso termine
                    console.log('✓ Proceso de Minecraft terminó. Reactivando botón...');
                    const playButton = document.getElementById('play-button');
                    if (playButton) {
                        playButton.disabled = false;
                        playButton.classList.remove('disabled');
                        updatePlayButtonState(); // Actualizar el texto del botón
                        console.log('✓ Botón reactivado. Estado:', {
                            disabled: playButton.disabled,
                            text: playButton.textContent,
                            isVersionInstalled: isVersionInstalled
                        });
                    }
                    updateStatus('Minecraft cerrado', 'secondary');
                }
            } catch (error) {
                console.error('Error en tracking:', error);
            }
        }
    }, 2000); // Cada 2 segundos para detectar cierre más rápido
}

// Verificar auto-backup
async function checkAutoBackup() {
    if (!config.auto_backup_enabled) return;
    
    const lastBackup = config.last_backup;
    const interval = config.auto_backup_interval || 7;
    
    if (lastBackup) {
        const lastDate = new Date(lastBackup);
        const daysSince = (Date.now() - lastDate.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSince < interval) return;
    }
    
    // Crear backup automático en una carpeta predeterminada
    try {
        // Crear carpeta de backups automáticos en el directorio del launcher
        // Usar una ruta relativa al directorio del launcher
        const autoBackupDir = './auto_backups';
        await window.electronAPI.createDirectory(autoBackupDir);
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
        const backupDir = `${autoBackupDir}/backup_${timestamp}`;
        await window.electronAPI.createDirectory(backupDir);
        
        // Crear archivo de metadatos
        const backupMetadata = {
            version: '1.0',
            created_at: new Date().toISOString(),
            launcher_version: '1.0',
            config_version: config.version || '1.0',
            is_auto_backup: true
        };
        const metadataPath = `${backupDir}/backup_metadata.json`;
        await window.electronAPI.writeFile(metadataPath, JSON.stringify(backupMetadata, null, 4));
        
        // Copiar configuración
        const configData = JSON.stringify(config, null, 4);
        const configPath = `${backupDir}/launcher_config.json`;
        await window.electronAPI.writeFile(configPath, configData);
        
        // Obtener todas las versiones instaladas
        const installedVersions = await window.electronAPI.getInstalledVersions();
        
        // Copiar mods de todas las versiones
        const versionsBackupDir = `${backupDir}/versions`;
        await window.electronAPI.createDirectory(versionsBackupDir);
        
        for (const version of installedVersions) {
            try {
                let profileId = null;
                for (const [key, value] of Object.entries(availableVersions)) {
                    if (version.id.toLowerCase().includes(value.id.toLowerCase().split('-')[0])) {
                        profileId = key;
                        break;
                    }
                }
                
                if (!profileId) {
                    profileId = version.id.split('-forge')[0] + '-forge';
                }
                
                const modsDirResult = await window.electronAPI.getModsDirectory(profileId);
                if (modsDirResult.success) {
                    const modsDir = modsDirResult.modsDir;
                    const modsResult = await window.electronAPI.listFiles(modsDir, '.jar');
                    
                    if (modsResult.success && modsResult.files && modsResult.files.length > 0) {
                        const versionBackupDir = `${versionsBackupDir}/${version.id}`;
                        await window.electronAPI.createDirectory(versionBackupDir);
                        const backupModsDir = `${versionBackupDir}/mods`;
                        await window.electronAPI.createDirectory(backupModsDir);
                        
                        for (const mod of modsResult.files) {
                            try {
                                const srcPath = `${modsDir}/${mod}`;
                                const destPath = `${backupModsDir}/${mod}`;
                                await window.electronAPI.copyFile(srcPath, destPath);
                            } catch (modError) {
                                console.error(`Error al copiar mod ${mod}:`, modError);
                            }
                        }
                    }
                }
            } catch (versionError) {
                console.error(`Error al hacer backup de versión ${version.id}:`, versionError);
            }
        }
        
        config.last_backup = new Date().toISOString();
        await window.electronAPI.saveConfig(config);
        
        console.log(`Auto-backup creado en: ${backupDir}`);
    } catch (error) {
        console.error('Error al crear auto-backup:', error);
    }
}

// Utilidades
function formatTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${hours}h ${minutes}m`;
}

// Cerrar modal al hacer clic fuera
window.onclick = function(event) {
    const modal = document.getElementById('settings-modal');
    if (event.target === modal) {
        modal.classList.remove('show');
        setTimeout(() => {
        modal.style.display = 'none';
        }, 300);
    }
}

// Funciones de Discord OAuth
async function checkDiscordLogin() {
    try {
        const result = await window.electronAPI.getDiscordUser();
        if (result.success && result.logged_in) {
            updateDiscordUI(result.user);
        } else {
            showDiscordLoginButton();
        }
    } catch (error) {
        console.error('Error al verificar login de Discord:', error);
        showDiscordLoginButton();
    }
}

function updateDiscordUI(user) {
    const loginButton = document.getElementById('discord-login-button');
    const userInfo = document.getElementById('discord-user-info');
    const userAvatar = document.getElementById('discord-user-avatar');
    const username = document.getElementById('discord-username');
    
    if (!loginButton || !userInfo) {
        console.warn('Elementos de Discord UI no encontrados');
        return;
    }
    
    // Ocultar botón de login
    loginButton.style.display = 'none';
    
    // Mostrar información del usuario
    userInfo.style.display = 'flex';
    
    if (userAvatar) {
        if (user.avatar) {
            userAvatar.src = user.avatar;
            userAvatar.style.display = 'block';
            userAvatar.onerror = () => {
                // Si falla la carga del avatar, ocultarlo
                userAvatar.style.display = 'none';
            };
        } else {
            userAvatar.style.display = 'none';
        }
    }
    
    if (username) {
        const displayName = user.discriminator && user.discriminator !== '0' 
            ? `${user.username}#${user.discriminator}` 
            : user.username;
        username.textContent = displayName;
    }
    
    // Forzar reflow para asegurar que los cambios se muestren
    void userInfo.offsetHeight;
}

function showDiscordLoginButton() {
    const loginButton = document.getElementById('discord-login-button');
    const userInfo = document.getElementById('discord-user-info');
    
    if (!loginButton || !userInfo) {
        console.warn('Elementos de Discord UI no encontrados');
        return;
    }
    
    loginButton.style.display = 'flex';
    userInfo.style.display = 'none';
    
    // Forzar reflow para asegurar que los cambios se muestren
    void loginButton.offsetHeight;
}

async function loginWithDiscord() {
    // Verificar si hay mantenimiento activo
    if (activeMaintenanceAlert) {
        showErrorAlert('El launcher está en modo mantenimiento. Por favor, espera a que termine el mantenimiento.');
        return;
    }
    try {
        const loginButton = document.getElementById('discord-login-button');
        const loginText = document.getElementById('discord-login-text');
        
        if (loginButton) {
            loginButton.disabled = true;
            if (loginText) loginText.textContent = 'Conectando...';
        }
        
        const result = await window.electronAPI.discordLogin();
        
        console.log('Resultado de Discord login:', result);
        
        if (result && result.success && result.user) {
            console.log('✅ LOGIN EXITOSO - Usuario:', result.user.username);
            
            // Actualizar UI inmediatamente antes de relanzar
            updateDiscordUI(result.user);
            
            // Forzar actualización visual inmediata usando requestAnimationFrame
            await new Promise(resolve => {
                requestAnimationFrame(() => {
                    updateDiscordUI(result.user);
                    resolve();
                });
            });
            
            updateStatus(`Sesión iniciada como ${result.user.username}`, 'green');
            
            console.log('Mostrando modal informativo...');
            
            // Mostrar modal personalizado
            showDiscordLoginSuccessModal();
            
            // Esperar a que el usuario cierre el modal antes de relanzar
            await waitForDiscordLoginSuccessModalClose();
            
            console.log('Relanzando aplicación...');
            
            // Relanzar la aplicación para refrescar todo el estado
            await window.electronAPI.relaunchApp();
        } else {
            console.error('❌ LOGIN FALLIDO - Result:', result);
            throw new Error('No se pudo obtener información del usuario');
        }
    } catch (error) {
        // Si es una cancelación, no mostrar error (el usuario simplemente cerró la ventana)
        if (error.message && error.message.includes('Autenticación cancelada')) {
            console.log('Login de Discord cancelado por el usuario');
            // No mostrar error, solo restaurar el botón
        } else {
            console.error('Error al iniciar sesión con Discord:', error);
            showErrorAlert(`Error al iniciar sesión: ${error.message}`);
        }
        showDiscordLoginButton();
    } finally {
        const loginButton = document.getElementById('discord-login-button');
        const loginText = document.getElementById('discord-login-text');
        
        if (loginButton) loginButton.disabled = false;
        if (loginText) loginText.textContent = 'Iniciar sesión con Discord';
    }
}

function showDiscordLoginSuccessModal() {
    const modal = document.getElementById('discord-login-success-modal');
    if (modal) {
        modal.classList.add('show');
    }
}

function closeDiscordLoginSuccessModal() {
    const modal = document.getElementById('discord-login-success-modal');
    if (modal) {
        modal.classList.remove('show');
        // Disparar evento personalizado para notificar que el modal se cerró
        modal.dispatchEvent(new CustomEvent('discord-login-modal-closed'));
    }
}

function waitForDiscordLoginSuccessModalClose() {
    return new Promise((resolve) => {
        const modal = document.getElementById('discord-login-success-modal');
        if (modal) {
            // Si ya está cerrado, resolver inmediatamente
            if (!modal.classList.contains('show')) {
                resolve();
                return;
            }
            
            // Esperar a que se cierre el modal
            const handleClose = () => {
                modal.removeEventListener('discord-login-modal-closed', handleClose);
                resolve();
            };
            modal.addEventListener('discord-login-modal-closed', handleClose);
            
            // También escuchar clic fuera del modal
            const handleBackdrop = (e) => {
                if (e.target === modal) {
                    closeDiscordLoginSuccessModal();
                }
            };
            modal.addEventListener('click', handleBackdrop);
            
            // Limpiar el listener cuando se cierre
            modal.addEventListener('discord-login-modal-closed', () => {
                modal.removeEventListener('click', handleBackdrop);
            }, { once: true });
        } else {
            resolve();
        }
    });
}

async function logoutDiscord() {
    try {
        const confirmed = await showConfirmModal('¿Estás seguro de que quieres cerrar sesión de Discord?');
        if (!confirmed) return;
        
        const result = await window.electronAPI.discordLogout();
        
        if (result.success) {
            showDiscordLoginButton();
            updateStatus('Sesión de Discord cerrada', 'secondary');
            
            // Recargar configuración
            await loadConfiguration();
            
            // Recargar lista de perfiles si está visible
            const activeTabButton = document.querySelector('.tab-button.active');
            if (activeTabButton && activeTabButton.dataset.tab === 'profiles') {
                loadProfilesList();
            }
            
            // Actualizar avatar del perfil
            updateProfileAvatar();
        } else {
            throw new Error('No se pudo cerrar sesión');
        }
    } catch (error) {
        console.error('Error al cerrar sesión de Discord:', error);
        showErrorAlert(`Error al cerrar sesión: ${error.message}`);
    }
}

// Función para cerrar la ventana
function closeWindow() {
    if (window.electronAPI && window.electronAPI.closeWindow) {
        window.electronAPI.closeWindow();
    }
}

// Función para resetear la aplicación (solo para desarrollo)
async function resetApp() {
    try {
        const confirmed = await showConfirmModal('¿Estás seguro de que quieres resetear la aplicación? Esto eliminará TODOS los datos guardados (configuración, tokens, sesión de Discord, etc.) y la dejará como recién instalada.');
        if (!confirmed) return;
        
        const result = await window.electronAPI.resetApp();
        
        if (result.success) {
            updateStatus('Aplicación reseteada. La aplicación se reiniciará...', 'green');
            
            // Esperar un momento antes de relanzar
            setTimeout(async () => {
                await window.electronAPI.relaunchApp();
            }, 1000);
        } else {
            throw new Error(result.error || 'No se pudo resetear la aplicación');
        }
    } catch (error) {
        console.error('Error al resetear aplicación:', error);
        showErrorAlert(`Error al resetear: ${error.message}`);
    }
}

// ============================================
// FUNCIONES DE AUTENTICACIÓN
// ============================================

// Verificar autenticación
async function checkAuth() {
    try {
        const token = await window.electronAPI.getAuthToken();
        if (token) {
            isAuthenticated = true;
            hideLoginModal();
            // Mostrar información del usuario autenticado
            showAuthUserInfo();
            // Iniciar polling de alertas
            startAlertsPolling();
            return true;
        } else {
            isAuthenticated = false;
            showLoginModal();
            hideAuthUserInfo();
            // Detener polling de alertas
            stopAlertsPolling();
            return false;
        }
    } catch (error) {
        console.error('Error al verificar autenticación:', error);
        isAuthenticated = false;
        showLoginModal();
        hideAuthUserInfo();
        // Detener polling de alertas
        stopAlertsPolling();
        return false;
    }
}

// Mostrar información del usuario autenticado
async function showAuthUserInfo() {
    try {
        // Obtener información del usuario desde la configuración
        const config = await window.electronAPI.loadConfig();
        const authInfo = document.getElementById('auth-user-info');
        const usernameSpan = document.getElementById('auth-username');
        
        if (authInfo && usernameSpan) {
            if (config.authUser && config.authUser.username) {
                const roleBadge = config.authUser.role === 'admin' ? '👑' : '👤';
                usernameSpan.textContent = `${roleBadge} ${config.authUser.username}`;
            } else {
                usernameSpan.textContent = '👤 Usuario';
            }
            authInfo.style.display = 'flex';
        }
    } catch (error) {
        console.error('Error al mostrar información del usuario:', error);
        const authInfo = document.getElementById('auth-user-info');
        if (authInfo) {
            authInfo.style.display = 'flex';
        }
    }
}

// Ocultar información del usuario
function hideAuthUserInfo() {
    const authInfo = document.getElementById('auth-user-info');
    if (authInfo) {
        authInfo.style.display = 'none';
    }
}

// Cerrar sesión
async function logoutAuth() {
    if (!confirm('¿Estás seguro de que quieres cerrar sesión?')) {
        return;
    }
    
    try {
        const result = await window.electronAPI.logout();
        if (result.success) {
            isAuthenticated = false;
            isTokenValidated = false; // También invalidar el token
            
            // Detener polling de alertas
            stopAlertsPolling();
            
            // Ocultar información del usuario
            hideAuthUserInfo();
            
            // Limpiar campos del formulario de login
            const usernameInput = document.getElementById('login-username');
            const passwordInput = document.getElementById('login-password');
            const loginError = document.getElementById('login-error');
            const loginSuccess = document.getElementById('login-success');
            
            if (usernameInput) {
                usernameInput.value = '';
            }
            if (passwordInput) {
                passwordInput.value = '';
            }
            if (loginError) {
                loginError.style.display = 'none';
                loginError.textContent = '';
            }
            if (loginSuccess) {
                loginSuccess.style.display = 'none';
            }
            
            // Limpiar campos de token si existen
            const tokenInput = document.getElementById('token-input');
            const tokenError = document.getElementById('token-error');
            const tokenSuccess = document.getElementById('token-success');
            
            if (tokenInput) {
                tokenInput.value = '';
            }
            if (tokenError) {
                tokenError.style.display = 'none';
                tokenError.textContent = '';
            }
            if (tokenSuccess) {
                tokenSuccess.style.display = 'none';
            }
            
            // Mostrar modal de login limpio
            showLoginModal();
            showTokenOverlay();
            
            console.log('Sesión cerrada exitosamente');
        }
    } catch (error) {
        console.error('Error al cerrar sesión:', error);
        // Aún así, intentar limpiar y mostrar login
        isAuthenticated = false;
        hideAuthUserInfo();
        
        // Limpiar campos
        const usernameInput = document.getElementById('login-username');
        const passwordInput = document.getElementById('login-password');
        const loginSuccess = document.getElementById('login-success');
        
        if (usernameInput) usernameInput.value = '';
        if (passwordInput) passwordInput.value = '';
        if (loginSuccess) loginSuccess.style.display = 'none';
        
        showLoginModal();
    }
}

// Mostrar modal de login
function showLoginModal() {
    const modal = document.getElementById('login-modal');
    const overlay = document.getElementById('token-overlay');
    
    // Limpiar campos y mensajes antes de mostrar
    const usernameInput = document.getElementById('login-username');
    const passwordInput = document.getElementById('login-password');
    const loginError = document.getElementById('login-error');
    const loginSuccess = document.getElementById('login-success');
    const loginSubmitBtn = document.getElementById('login-submit-btn');
    
    if (usernameInput) {
        usernameInput.value = '';
    }
    if (passwordInput) {
        passwordInput.value = '';
    }
    if (loginError) {
        loginError.style.display = 'none';
        loginError.textContent = '';
    }
    if (loginSuccess) {
        loginSuccess.style.display = 'none';
    }
    if (loginSubmitBtn) {
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.textContent = 'Iniciar Sesión';
    }
    
    if (modal) {
        modal.classList.add('show');
        // Enfocar el campo de usuario
        setTimeout(() => {
            if (usernameInput) {
                usernameInput.focus();
            }
        }, 100);
    }
    if (overlay) {
        overlay.classList.add('show');
    }
}

// Ocultar modal de login
function hideLoginModal() {
    const modal = document.getElementById('login-modal');
    if (modal) {
        modal.classList.remove('show');
    }
    
    // Asegurarse de limpiar todo al ocultar
    const usernameInput = document.getElementById('login-username');
    const passwordInput = document.getElementById('login-password');
    const loginError = document.getElementById('login-error');
    const loginSuccess = document.getElementById('login-success');
    const loginSubmitBtn = document.getElementById('login-submit-btn');
    
    if (usernameInput) usernameInput.value = '';
    if (passwordInput) passwordInput.value = '';
    if (loginError) {
        loginError.style.display = 'none';
        loginError.textContent = '';
    }
    if (loginSuccess) loginSuccess.style.display = 'none';
    if (loginSubmitBtn) {
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.textContent = 'Iniciar Sesión';
    }
}

// Enviar login
async function submitLogin() {
    const usernameInput = document.getElementById('login-username');
    const passwordInput = document.getElementById('login-password');
    const errorDiv = document.getElementById('login-error');
    const successDiv = document.getElementById('login-success');
    const submitBtn = document.getElementById('login-submit-btn');
    
    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    
    if (!username || !password) {
        if (errorDiv) {
            errorDiv.textContent = 'Por favor, ingresa usuario y contraseña';
            errorDiv.style.display = 'block';
        }
        return;
    }
    
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Iniciando sesión...';
    }
    
    try {
        const result = await window.electronAPI.login(username, password);
        
        if (result.success) {
            isAuthenticated = true;
            
            if (successDiv) {
                successDiv.style.display = 'block';
            }
            if (errorDiv) {
                errorDiv.style.display = 'none';
            }
            
            // Recargar configuración para obtener el token actualizado
            await loadConfiguration();
            
            // Mostrar información del usuario
            await showAuthUserInfo();
            
            // Iniciar polling de alertas
            startAlertsPolling();
            
            // Inicializar chat con el nuevo token
            if (config.authToken) {
                setTimeout(() => {
                    initializeChat();
                }, 500);
            }
            
            // Ocultar modal después de un breve delay y limpiar campos
            setTimeout(() => {
                // Limpiar campos antes de ocultar
                if (usernameInput) usernameInput.value = '';
                if (passwordInput) passwordInput.value = '';
                if (successDiv) successDiv.style.display = 'none';
                if (errorDiv) {
                    errorDiv.style.display = 'none';
                    errorDiv.textContent = '';
                }
                // Ocultar modal
                hideLoginModal();
                // Ahora mostrar modal de token
                checkTokenStatus();
            }, 1500);
        } else {
            if (errorDiv) {
                errorDiv.textContent = result.error || 'Error al iniciar sesión';
                errorDiv.style.display = 'block';
            }
            if (successDiv) {
                successDiv.style.display = 'none';
            }
            
            // Limpiar contraseña
            passwordInput.value = '';
            passwordInput.focus();
        }
    } catch (error) {
        console.error('Error al iniciar sesión:', error);
        if (errorDiv) {
            errorDiv.textContent = 'Error al iniciar sesión. Por favor, intenta nuevamente.';
            errorDiv.style.display = 'block';
        }
        if (successDiv) {
            successDiv.style.display = 'none';
        }
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Iniciar Sesión';
        }
    }
}

// Permitir Enter en los campos de login
document.addEventListener('DOMContentLoaded', () => {
    const usernameInput = document.getElementById('login-username');
    const passwordInput = document.getElementById('login-password');
    
    if (usernameInput) {
        usernameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                passwordInput.focus();
            }
        });
    }
    
    if (passwordInput) {
        passwordInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                submitLogin();
            }
        });
    }
});

// ============================================
// FUNCIONES DE VALIDACIÓN DE TOKEN
// ============================================

// Verificar estado del token
async function checkTokenStatus() {
    try {
        const status = await window.electronAPI.checkTokenStatus();
        if (status.validated) {
            isTokenValidated = true;
            hideTokenModal();
            hideTokenOverlay();
        } else {
            isTokenValidated = false;
            showTokenModal();
            showTokenOverlay();
        }
        return status;
    } catch (error) {
        console.error('Error al verificar estado del token:', error);
        isTokenValidated = false;
        showTokenModal();
        showTokenOverlay();
        return { validated: false };
    }
}

// Mostrar modal de token
function showTokenModal() {
    const modal = document.getElementById('token-modal');
    if (modal) {
        modal.classList.add('show');
        // Enfocar el input
        const tokenInput = document.getElementById('token-input');
        if (tokenInput) {
            setTimeout(() => tokenInput.focus(), 300);
        }
    }
}

// Ocultar modal de token
function hideTokenModal() {
    const modal = document.getElementById('token-modal');
    if (modal) {
        modal.classList.remove('show');
    }
}

// Mostrar overlay de bloqueo
function showTokenOverlay() {
    const overlay = document.getElementById('token-overlay');
    if (overlay) {
        overlay.classList.add('show');
    }
}

// Ocultar overlay de bloqueo
function hideTokenOverlay() {
    const overlay = document.getElementById('token-overlay');
    if (overlay) {
        overlay.classList.remove('show');
    }
}

// Validar y enviar token
async function submitToken() {
    const tokenInput = document.getElementById('token-input');
    const errorDiv = document.getElementById('token-error');
    const successDiv = document.getElementById('token-success');
    const submitBtn = document.getElementById('token-submit-btn');
    
    if (!tokenInput) return;
    
    const token = tokenInput.value.trim();
    
    if (!token) {
        if (errorDiv) {
            errorDiv.textContent = 'Por favor, ingresa un token.';
            errorDiv.style.display = 'block';
        }
        if (successDiv) {
            successDiv.style.display = 'none';
        }
        return;
    }
    
    // Deshabilitar botón mientras se valida
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Validando...';
    }
    
    try {
        const result = await window.electronAPI.validateToken(token);
        
        if (result.valid) {
            // Token válido
            isTokenValidated = true;
            
            if (successDiv) {
                successDiv.style.display = 'block';
            }
            if (errorDiv) {
                errorDiv.style.display = 'none';
            }
            
            // Ocultar modal después de un breve delay
            setTimeout(() => {
                hideTokenModal();
                hideTokenOverlay();
            }, 1500);
        } else {
            // Token inválido
            if (errorDiv) {
                errorDiv.textContent = result.error || 'Token inválido. Por favor, verifica tu token.';
                errorDiv.style.display = 'block';
            }
            if (successDiv) {
                successDiv.style.display = 'none';
            }
            
            // Limpiar input
            tokenInput.value = '';
            tokenInput.focus();
        }
    } catch (error) {
        console.error('Error al validar token:', error);
        if (errorDiv) {
            errorDiv.textContent = 'Error al validar token. Por favor, intenta nuevamente.';
            errorDiv.style.display = 'block';
        }
        if (successDiv) {
            successDiv.style.display = 'none';
        }
    } finally {
        // Rehabilitar botón
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Validar Token';
        }
    }
}

// ==================== SISTEMA DE ALERTAS ====================

// Iniciar polling de alertas
function startAlertsPolling() {
    // Limpiar intervalo anterior si existe
    stopAlertsPolling();
    
    // Consultar alertas inmediatamente
    checkAlerts();
    
    // Consultar cada 10 segundos
    alertsPollingInterval = setInterval(() => {
        checkAlerts();
    }, 10000); // 10 segundos
}

// Detener polling de alertas
function stopAlertsPolling() {
    if (alertsPollingInterval) {
        clearInterval(alertsPollingInterval);
        alertsPollingInterval = null;
    }
}

// Consultar alertas del servidor
async function checkAlerts() {
    if (!isAuthenticated) {
        return;
    }
    
    try {
        const result = await window.electronAPI.getAlerts();
        
        // Si hay un error pero no es crítico, continuar silenciosamente
        if (!result.success && result.error && result.error !== 'No autenticado') {
            // Solo loggear errores no críticos en modo desarrollo
            if (result.error.includes('ECONNREFUSED') || result.error.includes('fetch')) {
                // Servidor no disponible, es normal, no hacer nada
                return;
            }
        }
        
        if (result.success && result.alerts && result.alerts.length > 0) {
            // Verificar primero si hay alertas de mantenimiento activas
            const maintenanceAlerts = result.alerts.filter(alert => 
                alert.category === 'maintenance' && isMaintenanceActive(alert)
            );
            
            if (maintenanceAlerts.length > 0) {
                // Mostrar el overlay de mantenimiento con la más reciente
                const latestMaintenance = maintenanceAlerts.sort((a, b) => 
                    new Date(b.createdAt) - new Date(a.createdAt)
                )[0];
                showMaintenanceOverlay(latestMaintenance);
            } else {
                // Si no hay mantenimiento activo, ocultar el overlay
                hideMaintenanceOverlay();
            }
            
            // Mostrar solo alertas nuevas (excepto las de mantenimiento activas)
            result.alerts.forEach(alert => {
                if (!displayedAlerts.has(alert.id)) {
                    // Si es mantenimiento activo, ya se mostró el overlay
                    if (alert.category === 'maintenance' && isMaintenanceActive(alert)) {
                        displayedAlerts.add(alert.id);
                        return;
                    }
                    showAdminAlert(alert);
                    displayedAlerts.add(alert.id);
                }
            });
            
            // Verificar estado de mantenimiento periódicamente
            checkMaintenanceStatus();
        } else {
            // Si no hay alertas, ocultar mantenimiento
            hideMaintenanceOverlay();
        }
    } catch (error) {
        // Solo loggear errores críticos
        if (error.message && !error.message.includes('ECONNREFUSED') && !error.message.includes('fetch')) {
            console.error('Error al consultar alertas:', error);
        }
    }
}

// Almacenar alertas para acceso desde el modal
let currentAlertsMap = new Map();
let activeMaintenanceAlert = null; // Alerta de mantenimiento activa

// Verificar si una alerta de mantenimiento está activa
function isMaintenanceActive(alert) {
    if (alert.category !== 'maintenance') return false;
    
    const now = new Date();
    const metadata = alert.metadata || {};
    
    // Si hay fecha de inicio, verificar que ya haya comenzado
    if (metadata.startDate) {
        const startDate = new Date(metadata.startDate);
        if (now < startDate) return false; // Aún no ha comenzado
    }
    
    // Si hay fecha de fin, verificar que no haya terminado
    if (metadata.endDate) {
        const endDate = new Date(metadata.endDate);
        if (now > endDate) return false; // Ya terminó
    }
    
    // Si el estado del servidor es "offline" o "maintenance", está activo
    if (metadata.serverStatus === 'offline' || metadata.serverStatus === 'maintenance') {
        return true;
    }
    
    // Si no hay fecha de fin pero hay fecha de inicio y ya comenzó, está activo
    if (metadata.startDate && !metadata.endDate) {
        const startDate = new Date(metadata.startDate);
        if (now >= startDate) return true;
    }
    
    // Si no hay fechas pero es de tipo mantenimiento, considerar activo
    if (!metadata.startDate && !metadata.endDate) {
        return true;
    }
    
    return false;
}

// Bloquear todos los botones del launcher
function blockAllButtons() {
    // Botón Play
    const playButton = document.getElementById('play-button');
    if (playButton) {
        playButton.disabled = true;
        playButton.style.opacity = '0.5';
        playButton.style.cursor = 'not-allowed';
        playButton.setAttribute('data-maintenance-blocked', 'true');
    }
    
    // Botones de configuración y perfiles
    const settingsButton = document.getElementById('settings-icon-button');
    if (settingsButton) {
        settingsButton.style.pointerEvents = 'none';
        settingsButton.style.opacity = '0.5';
        settingsButton.style.cursor = 'not-allowed';
        settingsButton.setAttribute('data-maintenance-blocked', 'true');
    }
    
    const profileButton = document.getElementById('profile-icon-button');
    if (profileButton) {
        profileButton.style.pointerEvents = 'none';
        profileButton.style.opacity = '0.5';
        profileButton.style.cursor = 'not-allowed';
        profileButton.setAttribute('data-maintenance-blocked', 'true');
    }
    
    // Botón de agregar (+)
    const addButton = document.querySelector('.icon-plus')?.parentElement;
    if (addButton) {
        addButton.style.pointerEvents = 'none';
        addButton.style.opacity = '0.5';
        addButton.style.cursor = 'not-allowed';
        addButton.setAttribute('data-maintenance-blocked', 'true');
    }
    
    // Botones de versión
    const versionButtons = document.querySelectorAll('.version-icon');
    versionButtons.forEach(btn => {
        btn.style.pointerEvents = 'none';
        btn.style.opacity = '0.5';
        btn.style.cursor = 'not-allowed';
        btn.setAttribute('data-maintenance-blocked', 'true');
    });
    
    // Botón de login con Discord
    const discordButton = document.getElementById('discord-login-button');
    if (discordButton) {
        discordButton.disabled = true;
        discordButton.style.opacity = '0.5';
        discordButton.style.cursor = 'not-allowed';
        discordButton.setAttribute('data-maintenance-blocked', 'true');
    }
    
    // Botón de cerrar (opcional, puedes dejarlo habilitado o no)
    const closeButton = document.getElementById('close-button');
    if (closeButton) {
        closeButton.style.pointerEvents = 'none';
        closeButton.style.opacity = '0.5';
        closeButton.style.cursor = 'not-allowed';
        closeButton.setAttribute('data-maintenance-blocked', 'true');
    }
}

// Desbloquear todos los botones del launcher
function unblockAllButtons() {
    // Botón Play
    const playButton = document.getElementById('play-button');
    if (playButton && playButton.getAttribute('data-maintenance-blocked') === 'true') {
        playButton.disabled = false;
        playButton.style.opacity = '1';
        playButton.style.cursor = 'pointer';
        playButton.removeAttribute('data-maintenance-blocked');
    }
    
    // Botones de configuración y perfiles
    const settingsButton = document.getElementById('settings-icon-button');
    if (settingsButton && settingsButton.getAttribute('data-maintenance-blocked') === 'true') {
        settingsButton.style.pointerEvents = 'auto';
        settingsButton.style.opacity = '1';
        settingsButton.style.cursor = 'pointer';
        settingsButton.removeAttribute('data-maintenance-blocked');
    }
    
    const profileButton = document.getElementById('profile-icon-button');
    if (profileButton && profileButton.getAttribute('data-maintenance-blocked') === 'true') {
        profileButton.style.pointerEvents = 'auto';
        profileButton.style.opacity = '1';
        profileButton.style.cursor = 'pointer';
        profileButton.removeAttribute('data-maintenance-blocked');
    }
    
    // Botón de agregar (+)
    const addButton = document.querySelector('.icon-plus')?.parentElement;
    if (addButton && addButton.getAttribute('data-maintenance-blocked') === 'true') {
        addButton.style.pointerEvents = 'auto';
        addButton.style.opacity = '1';
        addButton.style.cursor = 'pointer';
        addButton.removeAttribute('data-maintenance-blocked');
    }
    
    // Botones de versión
    const versionButtons = document.querySelectorAll('.version-icon');
    versionButtons.forEach(btn => {
        if (btn.getAttribute('data-maintenance-blocked') === 'true') {
            btn.style.pointerEvents = 'auto';
            btn.style.opacity = '1';
            btn.style.cursor = 'pointer';
            btn.removeAttribute('data-maintenance-blocked');
        }
    });
    
    // Botón de login con Discord
    const discordButton = document.getElementById('discord-login-button');
    if (discordButton && discordButton.getAttribute('data-maintenance-blocked') === 'true') {
        discordButton.disabled = false;
        discordButton.style.opacity = '1';
        discordButton.style.cursor = 'pointer';
        discordButton.removeAttribute('data-maintenance-blocked');
    }
    
    // Botón de cerrar
    const closeButton = document.getElementById('close-button');
    if (closeButton && closeButton.getAttribute('data-maintenance-blocked') === 'true') {
        closeButton.style.pointerEvents = 'auto';
        closeButton.style.opacity = '1';
        closeButton.style.cursor = 'pointer';
        closeButton.removeAttribute('data-maintenance-blocked');
    }
}

// Intervalo para actualizar tiempo de mantenimiento
let maintenanceTimeInterval = null;

// Mostrar overlay de mantenimiento
function showMaintenanceOverlay(alert) {
    const overlay = document.getElementById('maintenance-overlay');
    if (!overlay) return;
    
    activeMaintenanceAlert = alert;
    const metadata = alert.metadata || {};
    
    // Guardar estado de mantenimiento en configuración para persistencia
    window.electronAPI.saveMaintenanceStatus({
        alertId: alert.id,
        title: alert.title,
        message: alert.message,
        metadata: metadata,
        createdAt: alert.createdAt
    }).catch(console.error);
    
    // Llenar información del mantenimiento
    document.getElementById('maintenance-title').textContent = alert.title || 'Mantenimiento en Curso';
    document.getElementById('maintenance-message').textContent = alert.message || 'El servidor está en mantenimiento';
    
    // Calcular fechas
    const now = new Date();
    const startDate = metadata.startDate ? new Date(metadata.startDate) : new Date(alert.createdAt);
    const endDate = metadata.endDate ? new Date(metadata.endDate) : null;
    
    // Información detallada
    let additionalInfo = '';
    if (metadata.startDate) {
        const startDateFormatted = formatDateLauncher(metadata.startDate);
        additionalInfo += `<div class="maintenance-info-item">
            <i class="fas fa-calendar-plus"></i>
            <div>
                <strong>Inicio:</strong>
                <span>${startDateFormatted}</span>
            </div>
        </div>`;
    }
    if (metadata.endDate) {
        const endDateFormatted = formatDateLauncher(metadata.endDate);
        additionalInfo += `<div class="maintenance-info-item">
            <i class="fas fa-calendar-check"></i>
            <div>
                <strong>Fin Estimado:</strong>
                <span>${endDateFormatted}</span>
            </div>
        </div>`;
    }
    if (metadata.serverStatus) {
        const statusText = {
            'offline': 'Servidor Offline',
            'maintenance': 'En Mantenimiento',
            'online': 'Servidor Online'
        };
        const statusIcon = {
            'offline': 'fa-server',
            'maintenance': 'fa-tools',
            'online': 'fa-check-circle'
        };
        additionalInfo += `<div class="maintenance-info-item">
            <i class="fas ${statusIcon[metadata.serverStatus] || 'fa-info-circle'}"></i>
            <div>
                <strong>Estado del Servidor:</strong>
                <span class="status-${metadata.serverStatus}">${statusText[metadata.serverStatus] || metadata.serverStatus}</span>
            </div>
        </div>`;
    }
    
    // Información adicional
    let extraInfo = '';
    if (alert.createdAt) {
        const createdDate = formatDateLauncher(alert.createdAt);
        extraInfo += `<div class="maintenance-extra-item">
            <i class="fas fa-clock"></i>
            <span>Notificación creada: ${createdDate}</span>
        </div>`;
    }
    if (alert.id) {
        extraInfo += `<div class="maintenance-extra-item">
            <i class="fas fa-fingerprint"></i>
            <span>ID: ${alert.id.substring(0, 8)}...</span>
        </div>`;
    }
    if (metadata.priority) {
        const priorityText = {
            'low': 'Baja',
            'normal': 'Normal',
            'high': 'Alta',
            'urgent': 'Urgente'
        };
        extraInfo += `<div class="maintenance-extra-item">
            <i class="fas fa-exclamation-circle"></i>
            <span>Prioridad: ${priorityText[metadata.priority] || metadata.priority}</span>
        </div>`;
    }
    
    const infoContainer = document.getElementById('maintenance-info');
    if (infoContainer) {
        infoContainer.innerHTML = additionalInfo || '<div class="maintenance-info-item">No hay información adicional disponible</div>';
    }
    
    const additionalInfoContainer = document.getElementById('maintenance-additional-info');
    if (additionalInfoContainer) {
        additionalInfoContainer.innerHTML = extraInfo || '';
    }
    
    // Configurar actualización de tiempo
    function updateMaintenanceTime() {
        const now = new Date();
        const start = startDate;
        const end = endDate;
        
        // Tiempo transcurrido
        const elapsed = now - start;
        const elapsedHours = Math.floor(elapsed / (1000 * 60 * 60));
        const elapsedMinutes = Math.floor((elapsed % (1000 * 60 * 60)) / (1000 * 60));
        const elapsedSeconds = Math.floor((elapsed % (1000 * 60)) / 1000);
        
        const elapsedTimeEl = document.getElementById('maintenance-elapsed-time');
        if (elapsedTimeEl) {
            elapsedTimeEl.textContent = `${String(elapsedHours).padStart(2, '0')}:${String(elapsedMinutes).padStart(2, '0')}:${String(elapsedSeconds).padStart(2, '0')}`;
        }
        
        // Tiempo restante (si hay fecha de fin)
        if (end) {
            const remaining = end - now;
            if (remaining > 0) {
                const remainingHours = Math.floor(remaining / (1000 * 60 * 60));
                const remainingMinutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
                const remainingSeconds = Math.floor((remaining % (1000 * 60)) / 1000);
                
                const remainingTimeEl = document.getElementById('maintenance-remaining-time');
                if (remainingTimeEl) {
                    remainingTimeEl.textContent = `${String(remainingHours).padStart(2, '0')}:${String(remainingMinutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
                    remainingTimeEl.className = 'time-value time-remaining';
                }
                
                // Actualizar barra de progreso
                const totalDuration = end - start;
                const progress = Math.min(100, Math.max(0, (elapsed / totalDuration) * 100));
                
                const progressContainer = document.getElementById('maintenance-progress-container');
                const progressFill = document.getElementById('maintenance-progress');
                const progressText = document.getElementById('maintenance-progress-text');
                
                if (progressContainer && progressFill && progressText) {
                    progressContainer.style.display = 'block';
                    progressFill.style.width = `${progress}%`;
                    progressText.textContent = `${Math.round(progress)}%`;
                }
            } else {
                // El mantenimiento ya debería haber terminado
                const remainingTimeEl = document.getElementById('maintenance-remaining-time');
                if (remainingTimeEl) {
                    remainingTimeEl.textContent = 'Finalizado';
                    remainingTimeEl.className = 'time-value time-finished';
                }
            }
        } else {
            // No hay fecha de fin, mostrar "Indefinido"
            const remainingTimeEl = document.getElementById('maintenance-remaining-time');
            if (remainingTimeEl) {
                remainingTimeEl.textContent = 'Indefinido';
                remainingTimeEl.className = 'time-value time-indefinite';
            }
        }
    }
    
    // Actualizar tiempo inmediatamente
    updateMaintenanceTime();
    
    // Actualizar cada segundo
    if (maintenanceTimeInterval) {
        clearInterval(maintenanceTimeInterval);
    }
    maintenanceTimeInterval = setInterval(updateMaintenanceTime, 1000);
    
    // Mostrar overlay
    overlay.classList.add('show');
    
    // Bloquear todos los botones
    blockAllButtons();
    
    // Deshabilitar todas las interacciones del body (excepto el overlay)
    document.body.style.pointerEvents = 'none';
    overlay.style.pointerEvents = 'auto';
}

// Ocultar overlay de mantenimiento
function hideMaintenanceOverlay() {
    const overlay = document.getElementById('maintenance-overlay');
    if (overlay) {
        overlay.classList.remove('show');
    }
    activeMaintenanceAlert = null;
    document.body.style.pointerEvents = 'auto';
    
    // Limpiar intervalo de tiempo
    if (maintenanceTimeInterval) {
        clearInterval(maintenanceTimeInterval);
        maintenanceTimeInterval = null;
    }
    
    // Desbloquear todos los botones
    unblockAllButtons();
    
    // Limpiar estado de mantenimiento guardado
    window.electronAPI.clearMaintenanceStatus().catch(console.error);
}

// Verificar y actualizar estado de mantenimiento
function checkMaintenanceStatus() {
    if (!activeMaintenanceAlert) {
        // Si no hay alerta activa pero el overlay está visible, verificar si hay mantenimiento guardado
        const overlay = document.getElementById('maintenance-overlay');
        if (overlay && overlay.classList.contains('show')) {
            // Verificar si hay mantenimiento guardado
            window.electronAPI.getMaintenanceStatus().then(result => {
                if (!result.success || !result.maintenance) {
                    hideMaintenanceOverlay();
                }
            }).catch(() => {
                // Si hay error, mantener el overlay (mejor prevenir)
            });
        }
        return;
    }
    
    // Si el mantenimiento ya terminó (según fechas), verificar si aún está activo en el servidor
    // Pero NO ocultar automáticamente - solo se oculta cuando se desactiva manualmente
    // Esto permite que el mantenimiento persista aunque pasen las fechas
    if (!isMaintenanceActive(activeMaintenanceAlert)) {
        // Solo ocultar si el estado del servidor es "online" explícitamente
        const metadata = activeMaintenanceAlert.metadata || {};
        if (metadata.serverStatus === 'online') {
            hideMaintenanceOverlay();
        }
    }
}

// Verificar estado de mantenimiento periódicamente (cada 30 segundos)
setInterval(() => {
    checkMaintenanceStatus();
}, 30000);

// Mostrar alerta del admin panel
// Obtener contenedor según categoría
function getAlertContainer(category) {
    const containerMap = {
        'general': 'admin-alerts-container-top-right',
        'maintenance': 'admin-alerts-container-center-top',
        'update': 'admin-alerts-container-top-left',
        'event': 'admin-alerts-container-center-top',
        'reward': 'admin-alerts-container-bottom-right',
        'restriction': 'admin-alerts-container-center-bottom',
        'config': 'admin-alerts-container-top-right',
        'achievement': 'admin-alerts-container-bottom-left',
        'promotion': 'admin-alerts-container-center-top',
        'reminder': 'admin-alerts-container-bottom-left',
        'command': 'admin-alerts-container-top-right'
    };
    
    const containerId = containerMap[category] || 'admin-alerts-container-top-right';
    return document.getElementById(containerId);
}

// Obtener icono según categoría
function getCategoryIcon(category, type) {
    const categoryIcons = {
        'general': { 'info': '📢', 'success': '✅', 'warning': '⚠️', 'error': '❌' },
        'maintenance': { 'info': '🔧', 'success': '✅', 'warning': '⚠️', 'error': '❌' },
        'update': { 'info': '⬆️', 'success': '✅', 'warning': '⚠️', 'error': '❌' },
        'event': { 'info': '🎉', 'success': '🎊', 'warning': '⚠️', 'error': '❌' },
        'reward': { 'info': '🎁', 'success': '💰', 'warning': '⚠️', 'error': '❌' },
        'restriction': { 'info': '🚫', 'success': '✅', 'warning': '⚠️', 'error': '⛔' },
        'config': { 'info': '⚙️', 'success': '✅', 'warning': '⚠️', 'error': '❌' },
        'achievement': { 'info': '🏆', 'success': '⭐', 'warning': '⚠️', 'error': '❌' },
        'promotion': { 'info': '🎯', 'success': '💎', 'warning': '⚠️', 'error': '❌' },
        'reminder': { 'info': '⏰', 'success': '✅', 'warning': '⚠️', 'error': '❌' },
        'command': { 'info': '💻', 'success': '✅', 'warning': '⚠️', 'error': '❌' }
    };
    
    const icons = categoryIcons[category] || categoryIcons['general'];
    return icons[type] || icons['info'];
}

// Formatear información adicional según categoría
function formatAlertExtraInfo(alert) {
    const meta = alert.metadata || {};
    let html = '';
    
    switch(alert.category) {
        case 'update':
            if (meta.version) {
                html += `<div class="alert-extra-badge"><i class="fas fa-code-branch"></i> v${meta.version}</div>`;
            }
            if (meta.forceUpdate) {
                html += `<div class="alert-extra-badge alert-badge-urgent"><i class="fas fa-exclamation-triangle"></i> Forzada</div>`;
            }
            break;
        case 'event':
            if (meta.eventType) {
                html += `<div class="alert-extra-badge"><i class="fas fa-star"></i> ${meta.eventType}</div>`;
            }
            if (meta.eventDate) {
                const date = new Date(meta.eventDate);
                html += `<div class="alert-extra-badge"><i class="fas fa-calendar"></i> ${date.toLocaleDateString()}</div>`;
            }
            break;
        case 'reward':
            if (meta.rewardType) {
                html += `<div class="alert-extra-badge alert-badge-reward"><i class="fas fa-gift"></i> ${meta.rewardType}</div>`;
            }
            if (meta.rewardValue) {
                html += `<div class="alert-extra-badge alert-badge-value"><i class="fas fa-coins"></i> ${meta.rewardValue}</div>`;
            }
            break;
        case 'restriction':
            if (meta.restrictionType) {
                html += `<div class="alert-extra-badge alert-badge-warning"><i class="fas fa-ban"></i> ${meta.restrictionType}</div>`;
            }
            if (meta.duration) {
                html += `<div class="alert-extra-badge"><i class="fas fa-clock"></i> ${meta.duration}</div>`;
            }
            break;
        case 'achievement':
            if (meta.achievementName) {
                html += `<div class="alert-extra-badge alert-badge-achievement"><i class="fas fa-trophy"></i> ${meta.achievementName}</div>`;
            }
            if (meta.level) {
                html += `<div class="alert-extra-badge"><i class="fas fa-level-up-alt"></i> Nivel ${meta.level}</div>`;
            }
            break;
        case 'promotion':
            if (meta.promoCode) {
                html += `<div class="alert-extra-badge alert-badge-promo"><i class="fas fa-ticket-alt"></i> ${meta.promoCode}</div>`;
            }
            if (meta.discount) {
                html += `<div class="alert-extra-badge alert-badge-discount"><i class="fas fa-percent"></i> ${meta.discount}% OFF</div>`;
            }
            break;
        case 'reminder':
            if (meta.reminderDate) {
                const date = new Date(meta.reminderDate);
                html += `<div class="alert-extra-badge"><i class="fas fa-bell"></i> ${date.toLocaleDateString()}</div>`;
            }
            break;
    }
    
    // Prioridad
    if (alert.priority && alert.priority !== 'normal') {
        const priorityLabels = {
            'low': 'Baja',
            'high': 'Alta',
            'urgent': 'Urgente'
        };
        const priorityClass = alert.priority === 'urgent' ? 'alert-badge-urgent' : 
                             alert.priority === 'high' ? 'alert-badge-high' : 'alert-badge-low';
        html += `<div class="alert-extra-badge ${priorityClass}"><i class="fas fa-flag"></i> ${priorityLabels[alert.priority] || alert.priority}</div>`;
    }
    
    return html;
}

// Función para formatear metadata visualmente en el modal de detalles del launcher
function formatMetadataVisualLauncher(metadata, category) {
    if (!metadata || Object.keys(metadata).length === 0) {
        return '<div class="metadata-empty-launcher"><i class="fas fa-info-circle"></i> No hay metadata adicional</div>';
    }
    
    const fieldConfig = {
        'priority': { icon: 'fa-flag', label: 'Prioridad', type: 'badge' },
        'startDate': { icon: 'fa-calendar-plus', label: 'Fecha de Inicio', type: 'date' },
        'endDate': { icon: 'fa-calendar-check', label: 'Fecha de Fin', type: 'date' },
        'serverStatus': { icon: 'fa-server', label: 'Estado del Servidor', type: 'status' },
        'version': { icon: 'fa-code-branch', label: 'Versión', type: 'text' },
        'forceUpdate': { icon: 'fa-exclamation-triangle', label: 'Actualización Forzada', type: 'boolean' },
        'downloadUrl': { icon: 'fa-link', label: 'URL de Descarga', type: 'link' },
        'eventDate': { icon: 'fa-calendar', label: 'Fecha del Evento', type: 'date' },
        'duration': { icon: 'fa-hourglass-half', label: 'Duración', type: 'text' },
        'eventType': { icon: 'fa-star', label: 'Tipo de Evento', type: 'text' },
        'rewardType': { icon: 'fa-gift', label: 'Tipo de Recompensa', type: 'text' },
        'rewardValue': { icon: 'fa-coins', label: 'Valor de Recompensa', type: 'value' },
        'rewardCode': { icon: 'fa-ticket-alt', label: 'Código de Recompensa', type: 'code' },
        'restrictionType': { icon: 'fa-ban', label: 'Tipo de Restricción', type: 'text' },
        'reason': { icon: 'fa-comment', label: 'Razón', type: 'text' },
        'serverIp': { icon: 'fa-network-wired', label: 'IP del Servidor', type: 'text' },
        'serverPort': { icon: 'fa-plug', label: 'Puerto del Servidor', type: 'text' },
        'mcVersion': { icon: 'fa-cube', label: 'Versión de Minecraft', type: 'text' },
        'autoApply': { icon: 'fa-magic', label: 'Aplicar Automáticamente', type: 'boolean' },
        'achievementName': { icon: 'fa-trophy', label: 'Nombre del Logro', type: 'text' },
        'level': { icon: 'fa-level-up-alt', label: 'Nivel', type: 'number' },
        'points': { icon: 'fa-star', label: 'Puntos', type: 'number' },
        'promoType': { icon: 'fa-tag', label: 'Tipo de Promoción', type: 'text' },
        'promoCode': { icon: 'fa-ticket-alt', label: 'Código Promocional', type: 'code' },
        'discount': { icon: 'fa-percent', label: 'Descuento', type: 'percent' },
        'expiresAt': { icon: 'fa-calendar-times', label: 'Expira', type: 'date' },
        'reminderDate': { icon: 'fa-bell', label: 'Fecha de Recordatorio', type: 'date' },
        'reminderType': { icon: 'fa-list', label: 'Tipo de Recordatorio', type: 'text' },
        'command': { icon: 'fa-terminal', label: 'Comando', type: 'code' },
        'params': { icon: 'fa-cogs', label: 'Parámetros', type: 'json' }
    };
    
    let html = '<div class="metadata-visual-container-launcher">';
    
    // Ordenar campos según importancia
    const orderedKeys = Object.keys(metadata).sort((a, b) => {
        const priority = ['priority', 'version', 'rewardCode', 'promoCode', 'command'];
        const aIndex = priority.indexOf(a);
        const bIndex = priority.indexOf(b);
        if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
        if (aIndex !== -1) return -1;
        if (bIndex !== -1) return 1;
        return a.localeCompare(b);
    });
    
    orderedKeys.forEach(key => {
        const value = metadata[key];
        const config = fieldConfig[key] || { icon: 'fa-circle', label: key, type: 'text' };
        
        let displayValue = '';
        
        switch(config.type) {
            case 'badge':
                const priorityLabels = { 'low': 'Baja', 'normal': 'Normal', 'high': 'Alta', 'urgent': 'Urgente' };
                const priorityClass = value === 'urgent' ? 'badge-urgent-launcher' : 
                                     value === 'high' ? 'badge-high-launcher' : 
                                     value === 'low' ? 'badge-low-launcher' : 'badge-normal-launcher';
                displayValue = `<span class="metadata-badge-launcher ${priorityClass}">${priorityLabels[value] || value}</span>`;
                break;
            case 'boolean':
                displayValue = value ? 
                    '<span class="metadata-badge-launcher badge-success-launcher"><i class="fas fa-check"></i> Sí</span>' : 
                    '<span class="metadata-badge-launcher badge-error-launcher"><i class="fas fa-times"></i> No</span>';
                break;
            case 'date':
                displayValue = `<span class="metadata-date-launcher">${formatDateLauncher(value)}</span>`;
                break;
            case 'link':
                displayValue = `<a href="${value}" target="_blank" class="metadata-link-launcher"><i class="fas fa-external-link-alt"></i> ${value}</a>`;
                break;
            case 'code':
                displayValue = `<span class="metadata-code-launcher">${value}</span>`;
                break;
            case 'value':
                displayValue = `<span class="metadata-value-highlight-launcher">${value}</span>`;
                break;
            case 'percent':
                displayValue = `<span class="metadata-percent-launcher">${value}%</span>`;
                break;
            case 'number':
                displayValue = `<span class="metadata-number-launcher">${value}</span>`;
                break;
            case 'status':
                const statusLabels = { 'online': 'En Línea', 'offline': 'Desconectado', 'maintenance': 'Mantenimiento' };
                const statusClass = value === 'online' ? 'badge-success-launcher' : 
                                   value === 'offline' ? 'badge-error-launcher' : 'badge-warning-launcher';
                displayValue = `<span class="metadata-badge-launcher ${statusClass}">${statusLabels[value] || value}</span>`;
                break;
            case 'json':
                displayValue = `<pre class="metadata-json-launcher">${JSON.stringify(value, null, 2)}</pre>`;
                break;
            default:
                displayValue = `<span class="metadata-text-launcher">${value}</span>`;
        }
        
        html += `
            <div class="metadata-field-launcher">
                <div class="metadata-label-launcher">
                    <i class="fas ${config.icon}"></i>
                    <span>${config.label}</span>
                </div>
                <div class="metadata-content-launcher">
                    ${displayValue}
                </div>
            </div>
        `;
    });
    
    html += '</div>';
    return html;
}

function showAdminAlert(alert) {
    // Guardar alerta en el mapa
    currentAlertsMap.set(alert.id, alert);
    
    // Si es una alerta de mantenimiento y está activa, bloquear la ventana
    if (isMaintenanceActive(alert)) {
        showMaintenanceOverlay(alert);
        // No mostrar la alerta normal si está bloqueando
        return;
    }
    
    // Obtener contenedor según categoría
    const container = getAlertContainer(alert.category);
    if (!container) return;
    
    // Crear elemento de alerta con clase de categoría
    const alertElement = document.createElement('div');
    alertElement.className = `admin-alert admin-alert-${alert.type || 'info'} admin-alert-category-${alert.category || 'general'}`;
    alertElement.id = `alert-${alert.id}`;
    alertElement.style.cursor = 'pointer';
    
    // Obtener icono según categoría
    const icon = getCategoryIcon(alert.category || 'general', alert.type || 'info');
    
    // Información adicional
    const extraInfo = formatAlertExtraInfo(alert);
    
    // Tiempo de auto-cierre según categoría (algunas categorías duran más)
    const autoCloseTimes = {
        'general': 10000,
        'update': 15000,
        'event': 12000,
        'reward': 20000,
        'restriction': 15000,
        'achievement': 18000,
        'promotion': 20000,
        'reminder': 10000,
        'command': 8000,
        'config': 10000
    };
    const autoCloseTime = autoCloseTimes[alert.category] || 10000;
    
    alertElement.innerHTML = `
        <div class="admin-alert-content" onclick="showAlertDetailsModal('${alert.id}')">
            <div class="admin-alert-icon admin-alert-icon-${alert.category || 'general'}">${icon}</div>
            <div class="admin-alert-body">
                <div class="admin-alert-header">
                    <div class="admin-alert-title">${alert.title || 'Alerta'}</div>
                    ${extraInfo ? `<div class="admin-alert-badges">${extraInfo}</div>` : ''}
                </div>
                <div class="admin-alert-message">${alert.message}</div>
            </div>
            <button class="admin-alert-close" onclick="event.stopPropagation(); closeAdminAlert('${alert.id}')">&times;</button>
        </div>
    `;
    
    container.appendChild(alertElement);
    
    // Animación de entrada según posición
    setTimeout(() => {
        alertElement.classList.add('show');
    }, 10);
    
    // Auto-cerrar según categoría
    if (alert.category !== 'maintenance') {
        setTimeout(() => {
            closeAdminAlert(alert.id);
        }, autoCloseTime);
    }
    
    // Marcar como leída después de mostrar
    setTimeout(() => {
        window.electronAPI.markAlertRead(alert.id).catch(console.error);
    }, 2000);
}

// Cerrar alerta
async function closeAdminAlert(alertId) {
    const alertElement = document.getElementById(`alert-${alertId}`);
    if (alertElement) {
        alertElement.classList.remove('show');
        setTimeout(() => {
            alertElement.remove();
        }, 300);
    }
    
    // Eliminar del mapa
    currentAlertsMap.delete(alertId);
    
    // Marcar como leída
    try {
        await window.electronAPI.markAlertRead(alertId);
    } catch (error) {
        console.error('Error al marcar alerta como leída:', error);
    }
}

// Función para obtener el nombre de la categoría
function getCategoryNameLauncher(category) {
    const names = {
        'alert': 'Alerta General',
        'maintenance': 'Mantenimiento',
        'update': 'Actualización',
        'event': 'Evento Especial',
        'reward': 'Recompensa',
        'restriction': 'Restricción',
        'config': 'Configuración',
        'achievement': 'Logro',
        'promotion': 'Promoción',
        'reminder': 'Recordatorio',
        'command': 'Comando'
    };
    return names[category] || 'Alerta';
}

// Función para formatear fecha
function formatDateLauncher(dateString) {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString('es-ES', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

// Mostrar modal de detalles de alerta
function showAlertDetailsModal(alertId) {
    const alert = currentAlertsMap.get(alertId);
    if (!alert) {
        console.error('Alerta no encontrada:', alertId);
        return;
    }
    
    const modal = document.getElementById('alert-details-modal-launcher');
    if (!modal) {
        console.error('Modal no encontrado');
        return;
    }
    
    // Llenar el modal con los datos de la alerta
    document.getElementById('alert-details-id-launcher').textContent = alert.id || 'N/A';
    document.getElementById('alert-details-title-launcher').textContent = alert.title || 'Sin título';
    document.getElementById('alert-details-message-launcher').textContent = alert.message || 'Sin mensaje';
    document.getElementById('alert-details-category-launcher').textContent = getCategoryNameLauncher(alert.category || 'alert');
    document.getElementById('alert-details-type-launcher').textContent = alert.type || 'info';
    document.getElementById('alert-details-priority-launcher').textContent = alert.metadata?.priority || 'normal';
    document.getElementById('alert-details-target-launcher').textContent = alert.targetUser || 'Todos los usuarios';
    document.getElementById('alert-details-created-launcher').textContent = formatDateLauncher(alert.createdAt);
    document.getElementById('alert-details-expires-launcher').textContent = alert.expiresAt ? formatDateLauncher(alert.expiresAt) : 'No expira';
    
    // Mostrar metadata completa con formato visual
    const metadataContainer = document.getElementById('alert-details-metadata-launcher');
    if (alert.metadata && Object.keys(alert.metadata).length > 0) {
        metadataContainer.innerHTML = formatMetadataVisualLauncher(alert.metadata, alert.category);
    } else {
        metadataContainer.innerHTML = '<div class="metadata-empty-launcher"><i class="fas fa-info-circle"></i> No hay metadata adicional</div>';
    }
    
    // Mostrar el modal
    modal.classList.add('show');
}

// Cerrar modal de detalles
function closeAlertDetailsModalLauncher() {
    const modal = document.getElementById('alert-details-modal-launcher');
    if (modal) {
        modal.classList.remove('show');
    }
}

// Cerrar modal al hacer clic fuera de él o con ESC
document.addEventListener('DOMContentLoaded', function() {
    const modal = document.getElementById('alert-details-modal-launcher');
    if (modal) {
        // Cerrar al hacer clic fuera del modal
        modal.addEventListener('click', function(e) {
            if (e.target === modal) {
                closeAlertDetailsModalLauncher();
            }
        });
        
        // Cerrar con tecla ESC
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && modal.classList.contains('show')) {
                closeAlertDetailsModalLauncher();
            }
        });
    }
});

// ==================== SISTEMA DE CHAT ====================

// Variables globales del chat
let chatSocket = null;
let chatServerUrl = null;
let currentChatUser = null;
let chatMessages = {}; // {username: [messages]}
let unreadMessages = {}; // {username: count}

// Obtener URL del servidor
async function getChatServerUrl() {
    // Detectar si estamos en modo desarrollo o producción
    let isDevMode = false;
    try {
        if (window.electronAPI && window.electronAPI.isDevMode) {
            isDevMode = await window.electronAPI.isDevMode();
        }
    } catch (error) {
        console.log('No se pudo detectar modo dev, asumiendo producción');
    }
    
    // Si estamos en modo desarrollo, SIEMPRE usar localhost
    if (isDevMode) {
        console.log('🔧 Modo DESARROLLO detectado: usando servidor local (localhost:3000)');
        return 'http://localhost:3000';
    }
    
    // Si estamos en producción, usar la URL guardada o Railway por defecto
    // PRIMERO: Usar la URL guardada en la configuración (la misma que se usó para login)
    if (config.chatServerUrl) {
        console.log('🌐 Producción: usando URL del servidor desde configuración:', config.chatServerUrl);
        return config.chatServerUrl;
    }
    
    // Si no hay URL guardada, usar Railway por defecto (producción)
    console.log('🌐 Producción: usando Railway por defecto');
    return 'https://web-production-18f33.up.railway.app';
}

// Inicializar chat
async function initializeChat() {
    try {
        const authToken = config.authToken;
        if (!authToken) {
            console.log('No hay token de autenticación, chat deshabilitado');
            const usersList = document.getElementById('chat-users-list');
            if (usersList) {
                usersList.innerHTML = '<div class="chat-empty-users">Inicia sesión para usar el chat</div>';
            }
            return;
        }
        
        chatServerUrl = await getChatServerUrl();
        console.log('Inicializando chat con servidor:', chatServerUrl);
        
        // Si ya hay una conexión, desconectarla primero
        if (chatSocket) {
            chatSocket.disconnect();
            chatSocket = null;
        }
        
        // Conectar WebSocket (socket.io maneja automáticamente ws/wss)
        chatSocket = io(chatServerUrl, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionAttempts: 5
        });
        
        chatSocket.on('connect', () => {
            console.log('✅ Conectado al servidor de chat');
            console.log('Token disponible:', authToken ? 'Sí' : 'No');
            if (authToken) {
                console.log('Token (primeros 20 caracteres):', authToken.substring(0, 20) + '...');
            }
            // Autenticar con token
            chatSocket.emit('authenticate', { token: authToken });
        });
        
        chatSocket.on('authenticated', (data) => {
            console.log('✅ Autenticado en chat:', data.username);
            refreshActiveUsers();
        });
        
        chatSocket.on('error', (error) => {
            console.error('Error en chat:', error);
            const errorMessage = error.message || (typeof error === 'string' ? error : JSON.stringify(error));
            console.error('Detalles del error:', errorMessage);
            const usersList = document.getElementById('chat-users-list');
            if (usersList) {
                usersList.innerHTML = `<div class="chat-empty-users">Error: ${errorMessage}</div>`;
            }
        });
        
        chatSocket.on('connect_error', (error) => {
            console.error('Error de conexión:', error);
            const usersList = document.getElementById('chat-users-list');
            if (usersList) {
                usersList.innerHTML = '<div class="chat-empty-users">Error de conexión al servidor</div>';
            }
        });
        
        chatSocket.on('private-message', (messageData) => {
            handleIncomingMessage(messageData);
        });
        
        chatSocket.on('user-online', (data) => {
            console.log('Usuario en línea:', data.username);
            refreshActiveUsers();
        });
        
        chatSocket.on('user-offline', (data) => {
            console.log('Usuario desconectado:', data.username);
            refreshActiveUsers();
        });
        
        chatSocket.on('active-users', (data) => {
            console.log('Usuarios activos recibidos vía WebSocket:', data.users);
            updateUsersList(data.users);
        });
        
        chatSocket.on('disconnect', () => {
            console.log('Desconectado del servidor de chat');
        });
        
        // Si no se conecta en 5 segundos, intentar cargar usuarios vía HTTP
        setTimeout(() => {
            if (!chatSocket || !chatSocket.connected) {
                console.log('WebSocket no conectado, intentando cargar usuarios vía HTTP...');
                refreshActiveUsers();
            }
        }, 5000);
        
    } catch (error) {
        console.error('Error al inicializar chat:', error);
        const usersList = document.getElementById('chat-users-list');
        if (usersList) {
            usersList.innerHTML = `<div class="chat-empty-users">Error: ${error.message}</div>`;
        }
    }
}

// Refrescar lista de usuarios activos
async function refreshActiveUsers() {
    const usersList = document.getElementById('chat-users-list');
    if (usersList) {
        usersList.innerHTML = '<div class="chat-loading">Cargando usuarios...</div>';
    }
    
    try {
        // Verificar si hay token de autenticación
        const authToken = config.authToken || (config.authUser && config.authUser.token);
        if (!authToken) {
            if (usersList) {
                usersList.innerHTML = '<div class="chat-empty-users">No hay sesión activa. Inicia sesión para usar el chat.</div>';
            }
            console.log('No hay token de autenticación para el chat');
            return;
        }
        
        chatServerUrl = chatServerUrl || await getChatServerUrl();
        console.log('Intentando cargar usuarios desde:', `${chatServerUrl}/api/chat/active-users`);
        console.log('Usando token (primeros 20 chars):', authToken.substring(0, 20) + '...');
        
        const response = await fetch(`${chatServerUrl}/api/chat/active-users`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${authToken}`,
                'Content-Type': 'application/json'
            }
        });
        
        console.log('Respuesta del servidor:', response.status, response.statusText);
        
        if (!response.ok) {
            const errorText = await response.text();
            let errorData;
            try {
                errorData = JSON.parse(errorText);
            } catch (e) {
                errorData = { error: errorText };
            }
            console.error('Error del servidor:', errorData);
            
            let errorMessage = `Error ${response.status}`;
            if (errorData.error) {
                errorMessage = errorData.error;
            }
            
            if (usersList) {
                if (response.status === 403) {
                    usersList.innerHTML = '<div class="chat-empty-users">Token inválido o expirado. Por favor, inicia sesión nuevamente.</div>';
                } else if (response.status === 404) {
                    usersList.innerHTML = '<div class="chat-empty-users">El servidor no tiene el chat habilitado. Usa el servidor local (localhost:3000) para desarrollo.</div>';
                } else {
                    usersList.innerHTML = `<div class="chat-empty-users">${errorMessage}</div>`;
                }
            }
            return;
        }
        
        const data = await response.json();
        console.log('Datos recibidos:', data);
        
        if (data.success) {
            updateUsersList(data.users);
            // También solicitar usuarios activos vía WebSocket si está conectado
            if (chatSocket && chatSocket.connected) {
                chatSocket.emit('get-active-users');
            }
        } else {
            if (usersList) {
                usersList.innerHTML = '<div class="chat-empty-users">Error al cargar usuarios</div>';
            }
        }
    } catch (error) {
        console.error('Error al refrescar usuarios:', error);
        if (usersList) {
            usersList.innerHTML = `<div class="chat-empty-users">Error de conexión: ${error.message}</div>`;
        }
    }
}

// Actualizar lista de usuarios en la UI
function updateUsersList(users) {
    const usersList = document.getElementById('chat-users-list');
    if (!usersList) return;
    
    if (users.length === 0) {
        usersList.innerHTML = '<div class="chat-empty-users">No hay usuarios activos</div>';
        return;
    }
    
    usersList.innerHTML = users.map(user => {
        const unread = unreadMessages[user.username] || 0;
        const unreadBadge = unread > 0 ? `<span class="chat-user-unread">${unread}</span>` : '';
        return `
            <div class="chat-user-item" onclick="openChatWithUser('${user.username}')">
                <span class="chat-user-name">${user.username}</span>
                ${unreadBadge}
            </div>
        `;
    }).join('');
}

// Abrir chat con un usuario
async function openChatWithUser(username) {
    currentChatUser = username;
    
    // Actualizar UI
    const currentUserEl = document.getElementById('chat-current-user');
    const currentUsernameEl = document.getElementById('chat-current-username');
    const messagesContainer = document.getElementById('chat-messages-container');
    const inputContainer = document.getElementById('chat-input-container');
    
    if (currentUserEl) currentUserEl.style.display = 'flex';
    if (currentUsernameEl) currentUsernameEl.textContent = username;
    if (inputContainer) inputContainer.style.display = 'flex';
    
    // Cargar mensajes
    await loadChatMessages(username);
    
    // Limpiar contador de no leídos
    unreadMessages[username] = 0;
    updateNotificationBadge();
    
    // Scroll al final
    scrollChatToBottom();
}

// Cargar mensajes de un usuario
async function loadChatMessages(username) {
    try {
        if (!config.authToken) return;
        
        chatServerUrl = chatServerUrl || await getChatServerUrl();
        const response = await fetch(`${chatServerUrl}/api/chat/messages/${username}`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${config.authToken}`,
                'Content-Type': 'application/json'
            }
        });
        
        if (response.ok) {
            const data = await response.json();
            if (data.success) {
                chatMessages[username] = data.messages || [];
                displayChatMessages(username);
            }
        }
    } catch (error) {
        console.error('Error al cargar mensajes:', error);
    }
}

// Mostrar mensajes en la UI
function displayChatMessages(username) {
    const messagesContainer = document.getElementById('chat-messages-container');
    if (!messagesContainer) return;
    
    const messages = chatMessages[username] || [];
    const currentUsername = config.authUser?.username || 'Usuario';
    
    if (messages.length === 0) {
        messagesContainer.innerHTML = `
            <div class="chat-empty-state">
                <div class="chat-empty-icon">💬</div>
                <div class="chat-empty-text">No hay mensajes aún</div>
            </div>
        `;
        return;
    }
    
    messagesContainer.innerHTML = messages.map(msg => {
        const isOwn = msg.from === currentUsername;
        const time = new Date(msg.timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
        return `
            <div class="chat-message ${isOwn ? 'chat-message-own' : 'chat-message-other'}">
                <div class="chat-message-content">
                    <div class="chat-message-text">${escapeHtml(msg.message)}</div>
                    <div class="chat-message-time">${time}</div>
                </div>
            </div>
        `;
    }).join('');
    
    scrollChatToBottom();
}

// Manejar mensaje entrante
function handleIncomingMessage(messageData) {
    const from = messageData.from;
    const currentUsername = config.authUser?.username || 'Usuario';
    
    // Determinar si es un mensaje que enviamos o recibimos
    const isFromMe = messageData.from === currentUsername;
    const targetUser = isFromMe ? messageData.to : messageData.from;
    
    // Agregar a la lista de mensajes del usuario correspondiente
    if (!chatMessages[targetUser]) {
        chatMessages[targetUser] = [];
    }
    
    // Verificar si el mensaje ya existe (para evitar duplicados)
    const messageExists = chatMessages[targetUser].some(msg => 
        msg.from === messageData.from && 
        msg.to === messageData.to && 
        msg.message === messageData.message &&
        Math.abs(new Date(msg.timestamp) - new Date(messageData.timestamp)) < 1000 // Mismo segundo
    );
    
    if (!messageExists) {
        chatMessages[targetUser].push(messageData);
    }
    
    // Si estamos viendo la conversación con este usuario, actualizar UI
    if (currentChatUser === targetUser) {
        displayChatMessages(targetUser);
    } else if (!isFromMe) {
        // Solo incrementar contador si es un mensaje recibido (no enviado por nosotros)
        unreadMessages[from] = (unreadMessages[from] || 0) + 1;
        updateNotificationBadge();
        refreshActiveUsers();
    }
}

// Enviar mensaje
async function sendChatMessage() {
    const input = document.getElementById('chat-message-input');
    if (!input || !currentChatUser) return;
    
    const message = input.value.trim();
    if (!message) return;
    
    if (!chatSocket || !chatSocket.connected) {
        showErrorAlert('No hay conexión con el servidor de chat');
        return;
    }
    
    // Crear mensaje optimista (mostrarlo inmediatamente)
    const currentUsername = config.authUser?.username || 'Usuario';
    const optimisticMessage = {
        from: currentUsername,
        to: currentChatUser,
        message: message,
        timestamp: new Date().toISOString()
    };
    
    // Mostrar mensaje inmediatamente (optimistic update)
    if (!chatMessages[currentChatUser]) {
        chatMessages[currentChatUser] = [];
    }
    chatMessages[currentChatUser].push(optimisticMessage);
    displayChatMessages(currentChatUser);
    
    // Limpiar input
    input.value = '';
    
    // Enviar mensaje al servidor
    chatSocket.emit('private-message', {
        to: currentChatUser,
        message: message
    });
    
    // Escuchar confirmación (el mensaje ya se mostró, esto es solo para confirmar)
    chatSocket.once('message-sent', (messageData) => {
        // El mensaje ya está mostrado, solo actualizar si hay diferencias
        console.log('Mensaje confirmado por servidor:', messageData);
    });
}

// Cerrar conversación actual
function closeChatConversation() {
    currentChatUser = null;
    
    const currentUserEl = document.getElementById('chat-current-user');
    const messagesContainer = document.getElementById('chat-messages-container');
    const inputContainer = document.getElementById('chat-input-container');
    
    if (currentUserEl) currentUserEl.style.display = 'none';
    if (inputContainer) inputContainer.style.display = 'none';
    
    if (messagesContainer) {
        messagesContainer.innerHTML = `
            <div class="chat-empty-state">
                <div class="chat-empty-icon">💬</div>
                <div class="chat-empty-text">Selecciona un usuario para chatear</div>
            </div>
        `;
    }
}

// Toggle chat panel
function toggleChat() {
    const chatPanel = document.getElementById('chat-panel');
    if (!chatPanel) return;
    
    if (chatPanel.classList.contains('chat-panel-open')) {
        chatPanel.classList.remove('chat-panel-open');
    } else {
        chatPanel.classList.add('chat-panel-open');
        // Verificar si hay token antes de inicializar
        if (!config.authToken) {
            const usersList = document.getElementById('chat-users-list');
            if (usersList) {
                usersList.innerHTML = '<div class="chat-empty-users">Inicia sesión para usar el chat</div>';
            }
            return;
        }
        
        if (!chatSocket || !chatSocket.connected) {
            initializeChat();
        } else {
            refreshActiveUsers();
        }
    }
}

// Actualizar badge de notificaciones
function updateNotificationBadge() {
    const badge = document.getElementById('chat-notification-badge');
    if (!badge) return;
    
    const total = Object.values(unreadMessages).reduce((sum, count) => sum + count, 0);
    if (total > 0) {
        badge.textContent = total > 99 ? '99+' : total;
        badge.style.display = 'inline-block';
    } else {
        badge.style.display = 'none';
    }
}

// Scroll al final del chat
function scrollChatToBottom() {
    const messagesContainer = document.getElementById('chat-messages-container');
    if (messagesContainer) {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
}

// Escapar HTML para prevenir XSS
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Permitir enviar mensaje con Enter
document.addEventListener('DOMContentLoaded', function() {
    const chatInput = document.getElementById('chat-message-input');
    if (chatInput) {
        chatInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                sendChatMessage();
            }
        });
    }
});


