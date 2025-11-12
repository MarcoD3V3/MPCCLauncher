const { app, BrowserWindow, ipcMain, dialog, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs').promises;
const { spawn } = require('child_process');
const os = require('os');
const { promisify } = require('util');
const exec = promisify(require('child_process').exec);
const AdmZip = require('adm-zip');
const fetch = require('node-fetch');
const { URL } = require('url');

// Función helper para obtener el directorio de datos de la aplicación en AppData\Roaming
function getAppDataDirectory() {
  const appDataPath = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appDataPath, '.MPCCLauncher');
}

// Función helper para obtener la ruta correcta a los scripts Python
// Cuando está empaquetado, los archivos .py están en resources/app.asar.unpacked
// Cuando está en desarrollo, están en __dirname
function getPythonScriptPath(scriptName) {
  const fsSync = require('fs');
  
  // Si estamos en desarrollo o los archivos están en __dirname
  const devPath = path.join(__dirname, scriptName);
  
  // Si estamos empaquetados, los archivos .py están en resources/app.asar.unpacked
  // process.resourcesPath apunta a resources/ cuando está empaquetado
  if (app.isPackaged) {
    // En modo empaquetado, los archivos extraídos están en resources/app.asar.unpacked
    const unpackedPath = path.join(process.resourcesPath, 'app.asar.unpacked', scriptName);
    // Verificar si existe
    if (fsSync.existsSync(unpackedPath)) {
      console.log(`Script Python encontrado en unpacked: ${unpackedPath}`);
      return unpackedPath;
    }
    
    // Fallback: intentar en el directorio de recursos directamente
    const resourcesPath = path.join(process.resourcesPath, scriptName);
    if (fsSync.existsSync(resourcesPath)) {
      console.log(`Script Python encontrado en resources: ${resourcesPath}`);
      return resourcesPath;
    }
    
    console.warn(`Script Python no encontrado en rutas empaquetadas, usando dev path: ${devPath}`);
  }
  
  // Devolver la ruta de desarrollo como fallback
  return devPath;
}

// Función helper para verificar si un Python es válido (no es un stub)
async function isValidPython(pythonPath) {
  try {
    // Verificar que el archivo existe
    await fs.access(pythonPath);
    
    // Filtrar stubs de Windows Store
    if (pythonPath.toLowerCase().includes('windowsapps')) {
      console.log('Ignorando stub de Windows Store:', pythonPath);
      return false;
    }
    
    // Intentar ejecutar --version para verificar que es un Python real
    try {
      const { stdout, stderr } = await exec(`"${pythonPath}" --version`, { timeout: 2000 });
      if (stdout || stderr) {
        console.log('Python válido encontrado:', pythonPath, stdout || stderr);
        return true;
      }
    } catch (e) {
      // Si falla --version, probablemente es un stub
      console.log('Python no válido (falló --version):', pythonPath);
      return false;
    }
    
    return false;
  } catch (e) {
    return false;
  }
}

// Función helper para encontrar el ejecutable de Python
async function findPythonExecutable() {
  const pythonCommands = ['python', 'python3', 'py'];
  
  // En Windows, usar 'where' para encontrar Python en el PATH
  if (os.platform() === 'win32') {
    for (const cmd of pythonCommands) {
      try {
        // Usar 'where' para encontrar el ejecutable en el PATH
        const { stdout } = await exec(`where ${cmd}`, { timeout: 3000 });
        if (stdout && stdout.trim()) {
          // Procesar todas las líneas (where puede devolver múltiples resultados)
          const lines = stdout.split('\n').map(line => line.trim()).filter(line => line);
          
          for (const pythonPath of lines) {
            if (pythonPath && pythonPath.endsWith('.exe')) {
              // Verificar que es un Python válido (no stub)
              if (await isValidPython(pythonPath)) {
                return pythonPath;
              }
            }
          }
        }
      } catch (e) {
        // Continuar con el siguiente comando
      }
    }
    
    // También buscar en rutas comunes de instalación (excluyendo WindowsApps)
    const commonPaths = [];
    
    if (process.env.LOCALAPPDATA) {
      commonPaths.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Python'));
      // NO incluir WindowsApps aquí, es solo un stub
    }
    if (process.env.PROGRAMFILES) {
      commonPaths.push(path.join(process.env.PROGRAMFILES, 'Python'));
    }
    if (process.env['ProgramFiles(x86)']) {
      commonPaths.push(path.join(process.env['ProgramFiles(x86)'], 'Python'));
    }
    if (process.env.APPDATA) {
      commonPaths.push(path.join(process.env.APPDATA, 'Local', 'Programs', 'Python'));
    }
    
    // Buscar python.exe directamente en estas rutas
    for (const basePath of commonPaths) {
      try {
        // Buscar python.exe directamente
        const pythonExe = path.join(basePath, 'python.exe');
        if (await isValidPython(pythonExe)) {
          return pythonExe;
        }
        
        // Buscar en subdirectorios
        try {
          const entries = await fs.readdir(basePath, { withFileTypes: true });
          for (const entry of entries) {
            if (entry.isDirectory()) {
              const subPythonExe = path.join(basePath, entry.name, 'python.exe');
              if (await isValidPython(subPythonExe)) {
                return subPythonExe;
              }
            }
          }
        } catch (e) {
          // Continuar buscando
        }
      } catch (e) {
        // Continuar buscando
      }
    }
  }
  
  // Para otros sistemas o como fallback, intentar ejecutar directamente
  for (const cmd of pythonCommands) {
    try {
      // Verificar si el comando existe ejecutando --version
      const result = await exec(`"${cmd}" --version`, { timeout: 2000 });
      if (result.stdout || result.stderr) {
        // Verificar que no sea el stub de Windows Store
        try {
          const { stdout: whereOut } = await exec(`where ${cmd}`, { timeout: 2000 });
          if (whereOut && !whereOut.toLowerCase().includes('windowsapps')) {
            console.log('Python encontrado en PATH:', cmd);
            return cmd;
          }
        } catch (e) {
          // Si where falla, usar el comando directamente
          console.log('Python encontrado en PATH (sin verificar where):', cmd);
          return cmd;
        }
      }
    } catch (e) {
      // Continuar con el siguiente comando
    }
  }
  
  // Si no se encuentra, lanzar un error más descriptivo
  throw new Error(
    'No se pudo encontrar Python instalado en el sistema.\n\n' +
    'Por favor, asegúrate de que Python esté instalado y agregado al PATH del sistema.\n' +
    'Puedes descargar Python desde: https://www.python.org/downloads/\n\n' +
    'Comandos probados: ' + pythonCommands.join(', ') + '\n' +
    'Asegúrate de marcar la opción "Add Python to PATH" durante la instalación.'
  );
}

// Configuración
const minecraftDirectory = getAppDataDirectory();
const configFile = path.join(getAppDataDirectory(), 'launcher_config.json');
const usedTokensFile = path.join(getAppDataDirectory(), 'used_tokens.json');
const validTokensFile = path.join(getAppDataDirectory(), 'valid_tokens.json');

// Configuración del servidor de administración de tokens
// Detectar modo desarrollo vs producción
const isDevMode = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');

// URLs del servidor según el entorno
const RAILWAY_SERVER_URL = 'https://web-production-18f33.up.railway.app/api/validate-token';
const LOCAL_SERVER_URL = 'http://localhost:3000/api/validate-token';

// Seleccionar URL según el modo
// Modo dev: localhost:3000 (admin panel local)
// Modo producción: Railway (servidor en la nube)
let TOKEN_VALIDATION_SERVER = process.env.TOKEN_SERVER_URL || 
  (isDevMode ? LOCAL_SERVER_URL : RAILWAY_SERVER_URL);

const TOKEN_VALIDATION_TIMEOUT = 10000; // 10 segundos
let AUTH_TOKEN = null; // JWT token para autenticación

// Log del modo y servidor usado
console.log(`🔧 Modo: ${isDevMode ? 'DESARROLLO' : 'PRODUCCIÓN'}`);
console.log(`🌐 Servidor de tokens: ${TOKEN_VALIDATION_SERVER}`);

// Cargar URL del servidor desde configuración al iniciar
async function loadTokenServerConfig() {
  try {
    const config = await loadConfig();
    // Solo usar la URL de configuración si no estamos en modo dev
    // O si el usuario la configuró manualmente (forzar modo)
    if (config.tokenServerUrl && (!isDevMode || config.forceServerUrl)) {
      TOKEN_VALIDATION_SERVER = config.tokenServerUrl;
      console.log('URL del servidor de tokens cargada desde configuración:', TOKEN_VALIDATION_SERVER);
    } else if (isDevMode) {
      // En modo dev, asegurar que use localhost
      TOKEN_VALIDATION_SERVER = LOCAL_SERVER_URL;
      console.log('Modo desarrollo: usando servidor local en', TOKEN_VALIDATION_SERVER);
    }
  } catch (error) {
    console.error('Error al cargar configuración del servidor de tokens:', error);
  }
}

// Validar token contra el servidor de administración (con reintentos)
async function validateTokenWithServer(token, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      if (attempt > 1) {
        console.log(`Reintentando validación (intento ${attempt}/${retries})...`);
        // Esperar antes de reintentar (backoff exponencial)
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      } else {
        console.log(`Validando token contra servidor: ${TOKEN_VALIDATION_SERVER}`);
      }
      
      const headers = {
        'Content-Type': 'application/json',
        'User-Agent': 'Minecraft-Launcher/1.0'
      };
      
      // Agregar token de autenticación si existe
      if (AUTH_TOKEN) {
        headers['Authorization'] = `Bearer ${AUTH_TOKEN}`;
      }
      
      const response = await fetch(TOKEN_VALIDATION_SERVER, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          token: token,
          timestamp: new Date().toISOString()
        }),
        timeout: TOKEN_VALIDATION_TIMEOUT
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Error del servidor (${response.status}):`, errorText);
        // Si es un error del servidor (no de conexión), no reintentar
        return { 
          valid: false, 
          error: `Error del servidor: ${response.status}`,
          fromServer: true 
        };
      }

      const result = await response.json();
      console.log('✅ Respuesta del servidor:', result);
      
      return {
        valid: result.valid === true || result.success === true,
        error: result.error || result.message,
        fromServer: true,
        data: result
      };
    } catch (error) {
      console.error(`Intento ${attempt} fallido:`, error.message);
      
      // Si es el último intento, retornar error
      if (attempt === retries) {
        // Si es un error de timeout o conexión, retornar información específica
        if (error.code === 'ETIMEDOUT' || error.code === 'ECONNREFUSED' || error.message.includes('timeout')) {
          return { 
            valid: false, 
            error: 'No se pudo conectar al servidor de validación después de varios intentos. Verifica tu conexión a internet.',
            fromServer: false,
            connectionError: true
          };
        }
        
        return { 
          valid: false, 
          error: `Error de conexión después de ${retries} intentos: ${error.message}`,
          fromServer: false,
          connectionError: true
        };
      }
      // Continuar con el siguiente intento
    }
  }
  // Esto no debería ejecutarse, pero por seguridad:
  return { 
    valid: false, 
    error: 'Error desconocido al validar token',
    fromServer: false,
    connectionError: true
  };
}

// Sincronizar tokens desde el servidor (con reintentos)
async function syncTokensFromServer(retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const syncUrl = TOKEN_VALIDATION_SERVER.replace('/validate-token', '/tokens');
      console.log(`Sincronizando tokens desde servidor (intento ${attempt}/${retries}):`, syncUrl);
      
      const headers = {
        'Content-Type': 'application/json'
      };
      
      // Agregar token de autenticación si existe
      if (AUTH_TOKEN) {
        headers['Authorization'] = `Bearer ${AUTH_TOKEN}`;
      }
      
      const response = await fetch(syncUrl, {
        method: 'GET',
        headers: headers,
        timeout: TOKEN_VALIDATION_TIMEOUT
      });

      if (response.ok) {
        const tokens = await response.json();
        // Obtener solo tokens disponibles (no usados)
        const availableTokens = tokens
          .filter(t => !t.used)
          .map(t => t.token);
        
        // Guardar en archivo local
        await fs.writeFile(validTokensFile, JSON.stringify({
          validTokens: availableTokens,
          lastSync: new Date().toISOString()
        }, null, 2), 'utf-8');
        
        console.log(`✅ Sincronizados ${availableTokens.length} tokens desde el servidor`);
        return availableTokens;
      } else {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (error) {
      console.log(`Intento ${attempt} fallido:`, error.message);
      if (attempt < retries) {
        // Esperar antes de reintentar (backoff exponencial)
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      } else {
        console.log('❌ No se pudo sincronizar tokens después de', retries, 'intentos');
      }
    }
  }
  return null;
}

// Lista de tokens válidos (fallback local si el servidor no está disponible)
// Por defecto, cargar desde archivo si existe
async function loadValidTokens() {
  try {
    const data = await fs.readFile(validTokensFile, 'utf-8');
    const tokensData = JSON.parse(data);
    return tokensData.validTokens || [];
  } catch (error) {
    // Si el archivo no existe, usar lista por defecto
    return [
      '80D16DF96B3162A97D3ABEE54B9ABA0FDEF2BD68226580D9B3590D5B8A65FF44'
      // Agrega más tokens válidos aquí como fallback
    ];
  }
}

let mainWindow;
let gameProcess = null;
let isTokenValidated = false;

// Configuración de Discord OAuth
// NOTA: Necesitarás crear una aplicación en https://discord.com/developers/applications
// y configurar el redirect URI como: http://localhost:3000/auth/discord/callback
// 
// INSTRUCCIONES:
// 1. Ve a https://discord.com/developers/applications
// 2. Crea una nueva aplicación o selecciona una existente
// 3. Copia el "Application ID" (Client ID) y pégalo abajo
// 4. Ve a "OAuth2" → copia el "Client Secret" y pégalo abajo
// 5. En "OAuth2" → "Redirects", agrega: http://localhost:3000/auth/discord/callback
//
// REEMPLAZA LOS VALORES ABAJO:
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1435393900318556363';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || 'd7nMKFsYzNJus_piGjrQHsviFMZ6ttZq';
const DISCORD_REDIRECT_URI = 'http://localhost:3000/auth/discord/callback';
const DISCORD_AUTH_URL = `https://discord.com/api/oauth2/authorize?client_id=${DISCORD_CLIENT_ID}&redirect_uri=${encodeURIComponent(DISCORD_REDIRECT_URI)}&response_type=code&scope=identify%20email`;

// Crear ventana de splash (pantalla de carga)
function createSplashWindow() {
  const splashWindow = new BrowserWindow({
    width: 400,
    height: 400,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    backgroundColor: '#000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    },
    show: false
  });

  // Obtener ruta correcta al splash.html (también puede estar en asar.unpacked)
  const splashPath = app.isPackaged 
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'splash.html')
    : path.join(__dirname, 'splash.html');
  
  // Verificar si existe en unpacked, si no, usar la ruta normal
  const fsSync = require('fs');
  const finalSplashPath = (app.isPackaged && fsSync.existsSync(splashPath)) 
    ? splashPath 
    : path.join(__dirname, 'splash.html');
  
  splashWindow.loadFile(finalSplashPath);
  splashWindow.center();
  
  splashWindow.once('ready-to-show', () => {
    splashWindow.show();
  });

  return splashWindow;
}

// Crear ventana principal
function createWindow() {
  // Tamaño de ventana más pequeño
  const width = 1400;
  const height = 800;
  
  mainWindow = new BrowserWindow({
    width: width,
    height: height,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      // Optimizaciones de rendimiento
      enableRemoteModule: false,
      backgroundThrottling: false,
      // Desactivar algunas características que pueden causar problemas
      offscreen: false
    },
    frame: false, // Sin bordes
    resizable: false,
    backgroundColor: '#0d0d0d',
    // Flags adicionales para evitar errores de GPU
    show: false // Mostrar después de cargar para mejor rendimiento
  });
  
  // Mostrar ventana después de que esté lista para evitar parpadeos
  mainWindow.once('ready-to-show', () => {
    // Verificar token antes de mostrar
    checkTokenStatus().then((status) => {
      if (status.validated) {
    mainWindow.show();
        // Notificar al renderer que el token está validado
        mainWindow.webContents.send('token-status', { validated: true });
      } else {
        mainWindow.show();
        // Notificar al renderer que necesita validar token
        mainWindow.webContents.send('token-status', { validated: false });
      }
    });
  });
  
  // Abrir DevTools para ver errores
  if (process.env.NODE_ENV === 'development' || process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
  
  // Logs de la consola del renderer
  mainWindow.webContents.on('console-message', (event, level, message) => {
    console.log(`[RENDERER ${level}]`, message);
  });

  mainWindow.loadFile('index.html');
  
  // Centrar ventana
  mainWindow.center();
}

// Cargar configuración
async function loadConfig() {
  try {
    const data = await fs.readFile(configFile, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    // Configuración por defecto
    return {
      username: '',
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
}

// Asegurar que el directorio AppData existe
async function ensureAppDataDirectory() {
  try {
    const appDataDir = getAppDataDirectory();
    await fs.mkdir(appDataDir, { recursive: true });
    return true;
  } catch (error) {
    console.error('Error al crear directorio AppData:', error);
    return false;
  }
}

// Guardar configuración
async function saveConfig(config) {
  try {
    // Asegurar que el directorio existe antes de guardar
    await ensureAppDataDirectory();
    await fs.writeFile(configFile, JSON.stringify(config, null, 4), 'utf-8');
    return true;
  } catch (error) {
    console.error('Error al guardar configuración:', error);
    return false;
  }
}

// Handler para guardar estado de mantenimiento
ipcMain.handle('save-maintenance-status', async (event, maintenanceData) => {
  try {
    const config = await loadConfig();
    config.maintenanceMode = maintenanceData;
    await saveConfig(config);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Handler para obtener estado de mantenimiento
ipcMain.handle('get-maintenance-status', async () => {
  try {
    const config = await loadConfig();
    return { success: true, maintenance: config.maintenanceMode || null };
  } catch (error) {
    return { success: false, maintenance: null };
  }
});

// Handler para limpiar estado de mantenimiento
ipcMain.handle('clear-maintenance-status', async () => {
  try {
    const config = await loadConfig();
    delete config.maintenanceMode;
    await saveConfig(config);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Cargar tokens usados
async function loadUsedTokens() {
  try {
    const data = await fs.readFile(usedTokensFile, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    // Si el archivo no existe, retornar objeto vacío
    return { usedTokens: [], validatedToken: null };
  }
}

// Guardar tokens usados
async function saveUsedTokens(tokensData) {
  try {
    await fs.writeFile(usedTokensFile, JSON.stringify(tokensData, null, 4), 'utf-8');
    return true;
  } catch (error) {
    console.error('Error al guardar tokens usados:', error);
    return false;
  }
}

// Validar token único
async function validateToken(token) {
  try {
    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      return { valid: false, error: 'Token no válido' };
    }

    const trimmedToken = token.trim();
    const tokenData = await loadUsedTokens();
    
    // Verificar si ya hay un token validado para esta instalación
    if (tokenData.validatedToken) {
      // Si el token ingresado es diferente al validado, rechazar
      if (tokenData.validatedToken !== trimmedToken) {
        return { valid: false, error: 'Ya existe un token validado para esta instalación' };
      }
      // Si es el mismo token, verificar nuevamente con el servidor
      const serverValidation = await validateTokenWithServer(trimmedToken);
      if (serverValidation.valid) {
        isTokenValidated = true;
        return { valid: true, message: 'Token válido' };
      } else if (serverValidation.connectionError) {
        // Si hay error de conexión pero el token ya estaba validado, permitir acceso
        isTokenValidated = true;
        return { valid: true, message: 'Token válido (modo offline)' };
      }
    }

    // Verificar si el token ya fue usado localmente
    if (tokenData.usedTokens && tokenData.usedTokens.includes(trimmedToken)) {
      return { valid: false, error: 'Este token ya ha sido usado' };
    }

    // PRIMERO: Intentar validar contra el servidor de administración
    console.log('Validando token contra servidor de administración...');
    const serverValidation = await validateTokenWithServer(trimmedToken);
    
    if (serverValidation.connectionError) {
      // Si no hay conexión, intentar sincronizar tokens primero
      console.log('No hay conexión al servidor, intentando sincronizar tokens...');
      const syncedTokens = await syncTokensFromServer();
      
      // Cargar tokens (sincronizados o locales)
      const validTokens = await loadValidTokens();
      
      if (!validTokens.includes(trimmedToken)) {
        // Si aún no está, intentar una última vez sincronizar
        console.log('Token no encontrado localmente, intentando sincronización final...');
        const finalSync = await syncTokensFromServer();
        const finalTokens = finalSync || validTokens;
        
        if (!finalTokens.includes(trimmedToken)) {
          return { 
            valid: false, 
            error: 'Token inválido y no se pudo conectar al servidor para validar. Verifica tu conexión a internet y que el servidor esté disponible.' 
          };
        }
      }
      // Token válido localmente pero sin conexión
      console.log('Token válido localmente (modo offline)');
    } else if (!serverValidation.valid) {
      // El servidor respondió pero el token no es válido
      return { 
        valid: false, 
        error: serverValidation.error || 'Token inválido según el servidor de administración.' 
      };
    }

    // Si llegamos aquí, el token es válido (del servidor o local)
    // Marcar como usado y guardar como token validado
    if (!tokenData.usedTokens) {
      tokenData.usedTokens = [];
    }
    tokenData.usedTokens.push(trimmedToken);
    tokenData.validatedToken = trimmedToken;
    tokenData.validatedAt = new Date().toISOString();
    tokenData.validatedFromServer = !serverValidation.connectionError;
    
    await saveUsedTokens(tokenData);
    isTokenValidated = true;
    
    return { 
      valid: true, 
      message: serverValidation.connectionError 
        ? 'Token validado correctamente (modo offline)' 
        : 'Token validado correctamente por el servidor' 
    };
  } catch (error) {
    console.error('Error al validar token:', error);
    return { valid: false, error: 'Error al validar token: ' + error.message };
  }
}

// Verificar si hay un token validado
async function checkTokenStatus() {
  try {
    const tokenData = await loadUsedTokens();
    if (tokenData.validatedToken) {
      isTokenValidated = true;
      return { validated: true, token: tokenData.validatedToken };
    }
    return { validated: false };
  } catch (error) {
    console.error('Error al verificar token:', error);
    return { validated: false };
  }
}

// IPC Handlers
ipcMain.handle('load-config', async () => {
  return await loadConfig();
});

ipcMain.handle('save-config', async (event, config) => {
  // Verificar token antes de permitir guardar configuración
  if (!isTokenValidated) {
    const status = await checkTokenStatus();
    if (!status.validated) {
      return { success: false, error: 'Token no validado' };
    }
  }
  return await saveConfig(config);
});

// Handlers para validación de token
ipcMain.handle('validate-token', async (event, token) => {
  return await validateToken(token);
});

ipcMain.handle('check-token-status', async () => {
  return await checkTokenStatus();
});

// ==================== AUTENTICACIÓN ====================

// Login
ipcMain.handle('login', async (event, username, password) => {
  try {
    const loginUrl = TOKEN_VALIDATION_SERVER.replace('/validate-token', '/auth/login');
    
    const response = await fetch(loginUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ username, password }),
      timeout: TOKEN_VALIDATION_TIMEOUT
    });
    
    if (!response.ok) {
      const errorData = await response.json();
      return { success: false, error: errorData.error || 'Error al iniciar sesión' };
    }
    
    const data = await response.json();
    AUTH_TOKEN = data.token;
    
    // Guardar token en configuración
    const config = await loadConfig();
    config.authToken = AUTH_TOKEN;
    config.authUser = data.user;
    
    // Guardar la URL del servidor usado para el login (para que el chat use la misma)
    const serverBaseUrl = loginUrl.replace('/api/auth/login', '');
    config.chatServerUrl = serverBaseUrl;
    
    await saveConfig(config);
    
    return { success: true, token: data.token, user: data.user };
  } catch (error) {
    console.error('Error en login:', error);
    return { success: false, error: error.message || 'Error de conexión' };
  }
});

// Obtener token de autenticación
ipcMain.handle('get-auth-token', async () => {
  // Cargar desde configuración si no está en memoria
  if (!AUTH_TOKEN) {
    try {
      const config = await loadConfig();
      if (config.authToken) {
        AUTH_TOKEN = config.authToken;
      }
    } catch (error) {
      console.error('Error al cargar token:', error);
    }
  }
  return AUTH_TOKEN;
});

// Logout
ipcMain.handle('logout', async () => {
  AUTH_TOKEN = null;
  
  // Limpiar de configuración
  const config = await loadConfig();
  delete config.authToken;
  delete config.authUser;
  await saveConfig(config);
  
  return { success: true };
});

// ==================== SISTEMA DE ALERTAS ====================

// Obtener alertas del usuario
ipcMain.handle('get-alerts', async () => {
  try {
    if (!AUTH_TOKEN) {
      // Cargar desde configuración si no está en memoria
      const config = await loadConfig();
      if (config.authToken) {
        AUTH_TOKEN = config.authToken;
      } else {
        return { success: false, alerts: [], error: 'No autenticado' };
      }
    }
    
    const alertsUrl = TOKEN_VALIDATION_SERVER.replace('/validate-token', '/alerts');
    
    const response = await fetch(alertsUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${AUTH_TOKEN}`
      },
      timeout: TOKEN_VALIDATION_TIMEOUT
    });
    
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        // Token inválido, limpiar
        AUTH_TOKEN = null;
        const config = await loadConfig();
        delete config.authToken;
        await saveConfig(config);
        return { success: false, alerts: [], error: 'Sesión expirada' };
      }
      return { success: false, alerts: [], error: `Error ${response.status}` };
    }
    
    const alerts = await response.json();
    return { success: true, alerts: alerts || [] };
  } catch (error) {
    // No mostrar errores de conexión en la consola (es normal si el servidor no está corriendo)
    // Solo loggear en modo desarrollo
    if (isDevMode) {
      console.log('Servidor de alertas no disponible:', error.code || error.message);
    }
    // Retornar éxito con array vacío para que no interrumpa el funcionamiento del launcher
    return { success: true, alerts: [], error: null };
  }
});

// Marcar alerta como leída
ipcMain.handle('mark-alert-read', async (event, alertId) => {
  try {
    if (!AUTH_TOKEN) {
      const config = await loadConfig();
      if (config.authToken) {
        AUTH_TOKEN = config.authToken;
      } else {
        return { success: false, error: 'No autenticado' };
      }
    }
    
    const readUrl = TOKEN_VALIDATION_SERVER.replace('/validate-token', `/alerts/${alertId}/read`);
    
    const response = await fetch(readUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${AUTH_TOKEN}`
      },
      timeout: TOKEN_VALIDATION_TIMEOUT
    });
    
    if (!response.ok) {
      return { success: false, error: `Error ${response.status}` };
    }
    
    return { success: true };
  } catch (error) {
    // No mostrar errores de conexión (es normal si el servidor no está corriendo)
    // Solo loggear en modo desarrollo
    if (isDevMode) {
      console.log('No se pudo marcar alerta como leída (servidor no disponible)');
    }
    // Retornar éxito silenciosamente para no interrumpir el funcionamiento
    return { success: true, error: null };
  }
});

// Handler para configurar la URL del servidor de tokens
ipcMain.handle('set-token-server-url', async (event, url) => {
  try {
    // Validar que sea una URL válida
    new URL(url); // Esto lanzará error si no es válida
    // Guardar en configuración
    const config = await loadConfig();
    config.tokenServerUrl = url;
    await saveConfig(config);
    // Actualizar variable global
    TOKEN_VALIDATION_SERVER = url;
    console.log('URL del servidor de tokens actualizada:', TOKEN_VALIDATION_SERVER);
    return { success: true };
  } catch (error) {
    return { success: false, error: 'URL inválida: ' + error.message };
  }
});

// Handler para obtener la URL del servidor de tokens
ipcMain.handle('get-token-server-url', async () => {
  try {
    const config = await loadConfig();
    return { 
      success: true, 
      url: config.tokenServerUrl || TOKEN_VALIDATION_SERVER 
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Función para obtener el directorio de Minecraft de una versión (misma lógica que Python)
function getMinecraftDirectory(versionId) {
  const appDataDir = getAppDataDirectory();
  
  // Si es la versión con datapack, usar nombres de carpeta descriptivos
  if (versionId === '1.20.1-forge-datapack') {
    return path.join(appDataDir, 'pi polla con cebolla');
  }
  if (versionId === '1.20.1-forge-mipolla-con-cebolla') {
    return path.join(appDataDir, 'mi polla con cebolla2');
  }
  
  // Si el versionId ya es un ID completo (contiene números de versión de Forge), usarlo directamente
  if (versionId.includes('-forge-') && /-\d+\./.test(versionId)) {
    // Es un ID completo como "1.20.1-forge-47.4.5"
    const safeVersion = versionId.replace(/\//g, '_').replace(/\\/g, '_');
    return path.join(appDataDir, `minecraft_launcher_${safeVersion}`);
  }
  
  // Extraer el ID base de la versión (misma lógica que Python)
  let versionBase = versionId;
  if (versionId.includes('-forge-')) {
    const parts = versionId.split('-forge-');
    if (parts.length > 1) {
      versionBase = parts[0] + '-forge';
    }
  } else if ((versionId.match(/-forge/g) || []).length > 1) {
    const idx = versionId.indexOf('-forge') + 6;
    versionBase = versionId.substring(0, idx);
  }
  
  // Limpiar el ID de versión para usar como nombre de carpeta
  const safeVersion = versionBase.replace(/\//g, '_').replace(/\\/g, '_');
  return path.join(appDataDir, `minecraft_launcher_${safeVersion}`);
}

ipcMain.handle('get-app-data-directory', async () => {
  try {
    const appDataDir = getAppDataDirectory();
    return { success: true, path: appDataDir };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-mods-directory', async (event, versionId) => {
  try {
    const scriptDir = __dirname;
    
    // IMPORTANTE: Usar siempre getMinecraftDirectory para obtener el directorio correcto
    // Esto asegura que los datapacks usen sus nombres descriptivos y no se creen carpetas duplicadas
    let minecraftDir = getMinecraftDirectory(versionId);
    
    // Verificar que el directorio existe o tiene la estructura correcta
    // Para datapacks, verificar que existe y tiene versions
    const datapackNames = {
      '1.20.1-forge-datapack': 'pi polla con cebolla',
      '1.20.1-forge-mipolla-con-cebolla': 'mi polla con cebolla2'
    };
    
    if (datapackNames[versionId]) {
      // Verificar que el directorio del datapack existe
      try {
        const stat = await fs.stat(minecraftDir);
        if (!stat.isDirectory()) {
          // Si no es un directorio válido, crear uno nuevo
          await fs.mkdir(minecraftDir, { recursive: true });
        }
        
        // Verificar que tiene la estructura de versions
        const versionsDir = path.join(minecraftDir, 'versions');
        try {
          await fs.access(versionsDir);
          // Si existe, verificar que tiene contenido
          const versionDirs = await fs.readdir(versionsDir);
          if (versionDirs.length === 0) {
            console.log(`Directorio de datapack existe pero está vacío: ${minecraftDir}`);
          }
        } catch (e) {
          // No tiene versions, pero el directorio existe (aún no instalado)
          console.log(`Directorio de datapack existe pero no tiene versions aún: ${minecraftDir}`);
        }
      } catch (e) {
        // Directorio no existe, se creará cuando se instale
        console.log(`Directorio de datapack no existe aún, se creará al instalar: ${minecraftDir}`);
      }
    } else {
      // Para versiones normales, verificar que existe
      try {
        await fs.access(minecraftDir);
      } catch (e) {
        // Directorio no existe, crear estructura básica
        await fs.mkdir(minecraftDir, { recursive: true });
      }
    }
    
    const modsDir = path.join(minecraftDir, 'mods');
    
    // Asegurar que el directorio de mods existe
    try {
      await fs.mkdir(modsDir, { recursive: true });
      console.log(`Directorio de mods creado/verificado: ${modsDir}`);
    } catch (e) {
      console.error('Error al crear directorio de mods:', e);
      // Continuar de todas formas, puede que ya exista
    }
    
    return { success: true, modsDir: modsDir };
  } catch (error) {
    console.error('Error al obtener directorio de mods:', error);
    return { success: false, error: error.message };
  }
});

// Handler helper para obtener versiones instaladas (sin recursión)
async function getInstalledVersionsHelper() {
  try {
    const versions = [];
    const appDataDir = getAppDataDirectory();
    const versionIdsFound = new Set(); // Para evitar duplicados
    
    // Función auxiliar para buscar versiones en un directorio
    const searchVersionsInDir = async (dirPath) => {
      const versionsPath = path.join(dirPath, 'versions');
      if (await fs.access(versionsPath).then(() => true).catch(() => false)) {
        const dirs = await fs.readdir(versionsPath);
        for (const dir of dirs) {
          const versionPath = path.join(versionsPath, dir);
          const versionStat = await fs.stat(versionPath);
          if (versionStat.isDirectory()) {
            const dirVersionId = dir.toLowerCase();
            // Buscar cualquier versión de Forge instalada
            if (dirVersionId.includes('forge')) {
              // Verificar que tenga un archivo JSON de versión
              const jsonFile = path.join(versionPath, `${dir}.json`);
              try {
                await fs.access(jsonFile);
                // Usar el ID completo de la versión (ej: "1.20.1-forge-xxx")
                // Solo agregar si no está duplicado
                if (!versionIdsFound.has(dir)) {
                  versions.push({ id: dir });
                  versionIdsFound.add(dir);
                }
              } catch (e) {
                // Si no tiene JSON, no es una versión válida
              }
            }
          }
        }
      }
    };
    
    // 1. Buscar en directorios nuevos (separados por versión)
    // Incluir tanto los que empiezan con minecraft_launcher_ como los nombres de datapack
    try {
      const files = await fs.readdir(appDataDir);
      const datapackNames = ['pi polla con cebolla', 'mi polla con cebolla2'];
      const versionDirs = files.filter(file => {
        return file.startsWith('minecraft_launcher_') || datapackNames.includes(file);
      });
      
      for (const versionDirName of versionDirs) {
        const versionDirPath = path.join(appDataDir, versionDirName);
        const stat = await fs.stat(versionDirPath);
        
        if (stat.isDirectory()) {
          await searchVersionsInDir(versionDirPath);
        }
      }
    } catch (e) {
      // Si el directorio no existe aún, no hay versiones instaladas
      console.log('Directorio AppData no existe aún:', e.message);
    }
    
    // 2. Buscar en el directorio antiguo como fallback (para versiones ya instaladas en ubicación antigua)
    const oldDirectory = path.join(appDataDir, 'minecraft_launcher');
    try {
      const oldDirStat = await fs.stat(oldDirectory);
      if (oldDirStat.isDirectory()) {
        await searchVersionsInDir(oldDirectory);
      }
    } catch (e) {
      // Directorio antiguo no existe, ignorar
    }
    
    return versions;
  } catch (error) {
    console.error('Error al obtener versiones:', error);
    return [];
  }
}

ipcMain.handle('get-installed-versions', async () => {
  return await getInstalledVersionsHelper();
});

ipcMain.handle('install-minecraft-version', async (event, options) => {
  try {
    // Verificar token antes de permitir instalar
    if (!isTokenValidated) {
      const status = await checkTokenStatus();
      if (!status.validated) {
        return { success: false, error: 'Token no validado. Por favor, ingresa un token válido.' };
      }
    }
    
    console.log('=== INICIANDO INSTALACIÓN DE MINECRAFT ===');
    console.log('Versión solicitada:', options?.version || '1.20.1-forge');
    
    const config = await loadConfig();
    
    // Usar script Python para instalar Minecraft
    const pythonScript = getPythonScriptPath('install_minecraft.py');
    
    // Verificar que el script existe
    try {
      await fs.access(pythonScript);
    } catch (e) {
      throw new Error(`Script Python no encontrado: ${pythonScript}`);
    }
    
    // Preparar opciones para Python
    const pythonOptions = {
      version: options?.version || '1.20.1-forge'
    };
    
    console.log('Ejecutando script Python de instalación...');
    console.log('Opciones enviadas a Python:', JSON.stringify(pythonOptions, null, 2));
    
    // Encontrar ejecutable de Python
    let pythonExe;
    try {
      pythonExe = await findPythonExecutable();
      console.log('Usando Python:', pythonExe);
    } catch (pythonError) {
      console.error('Error al encontrar Python:', pythonError);
      throw new Error(`No se pudo encontrar Python instalado en el sistema.\n\n${pythonError.message}\n\nPor favor, instala Python desde https://www.python.org/downloads/ y asegúrate de marcar "Add Python to PATH" durante la instalación.`);
    }
    
    // Ejecutar script Python
    const pythonProcess = spawn(pythonExe, [pythonScript], {
      cwd: __dirname,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    
    // Enviar opciones como JSON
    pythonProcess.stdin.write(JSON.stringify(pythonOptions));
    pythonProcess.stdin.end();
    
    // Capturar salida
    let stdout = '';
    let stderr = '';
    let lastProgress = 0;
    
    pythonProcess.stdout.on('data', (data) => {
      const text = data.toString();
      stdout += text;
      
      // Procesar líneas de progreso en tiempo real
      const lines = text.split('\n').filter(line => line.trim());
      for (const line of lines) {
        try {
          const progressData = JSON.parse(line);
          if (progressData.status) {
            // Emitir evento de progreso
            mainWindow.webContents.send('install-progress', progressData);
            lastProgress = progressData.progress || lastProgress;
          }
        } catch (e) {
          // Ignorar líneas que no son JSON
        }
      }
    });
    
    pythonProcess.stderr.on('data', (data) => {
      stderr += data.toString();
      console.error('Python stderr:', data.toString());
    });
    
    // Esperar a que termine
    return new Promise((resolve, reject) => {
      pythonProcess.on('close', (code) => {
        console.log('Script Python finalizado con código:', code);
        console.log('stdout completo:', stdout);
        
        if (stderr) {
          console.error('stderr completo:', stderr);
        }
        
        try {
          // Buscar el último JSON válido en stdout (el resultado final)
          const lines = stdout.split('\n').filter(line => line.trim());
          console.log('Total de líneas en stdout:', lines.length);
          console.log('Últimas 5 líneas:', lines.slice(-5));
          
          let lastResult = null;
          
          // Buscar desde el final hacia atrás el JSON que tiene 'success'
          for (let i = lines.length - 1; i >= 0; i--) {
            try {
              const parsed = JSON.parse(lines[i]);
              // Si tiene 'success', es el resultado final
              if ('success' in parsed) {
                lastResult = parsed;
                console.log('Resultado encontrado en línea', i, ':', parsed);
                break;
              }
            } catch (e) {
              // Ignorar líneas que no son JSON válido
              continue;
            }
          }
          
          if (lastResult) {
            // Verificar que el resultado tenga version_id válido
            if (!lastResult.version_id && lastResult.success) {
              console.warn('Advertencia: Instalación exitosa pero version_id es null/undefined');
              // Intentar buscar en los mensajes de progreso
              for (let i = lines.length - 1; i >= 0; i--) {
                try {
                  const parsed = JSON.parse(lines[i]);
                  if (parsed.version_id) {
                    lastResult.version_id = parsed.version_id;
                    console.log('version_id encontrado en mensaje de progreso:', parsed.version_id);
                    break;
                  }
                } catch (e) {
                  continue;
                }
              }
            }
            
            console.log('Resultado de instalación final:', lastResult);
            resolve(lastResult);
          } else {
            throw new Error('No se pudo parsear el resultado de la instalación. stdout: ' + stdout.substring(0, 500));
          }
        } catch (error) {
          console.error('Error al procesar resultado:', error);
          reject(new Error(`Error al procesar instalación: ${error.message}`));
        }
      });
      
      pythonProcess.on('error', (error) => {
        console.error('Error al ejecutar script Python:', error);
        if (error.code === 'ENOENT') {
          reject(new Error(`No se pudo encontrar Python en la ruta: ${pythonExe}\n\nPor favor, asegúrate de que Python esté instalado y agregado al PATH del sistema.\nPuedes descargar Python desde: https://www.python.org/downloads/`));
        } else {
          reject(new Error(`Error al ejecutar instalación: ${error.message}`));
        }
      });
    });
    
  } catch (error) {
    console.error('Error en install-minecraft-version:', error);
    return {
      success: false,
      error: error.message,
      error_type: error.constructor.name
    };
  }
});

ipcMain.handle('select-file', async (event, options) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: options.title || 'Seleccionar archivo',
    filters: options.filters || [{ name: 'Todos', extensions: ['*'] }],
    properties: options.properties || ['openFile']
  });
  
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('select-directory', async (event, options) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: options.title || 'Seleccionar carpeta',
    properties: ['openDirectory']
  });
  
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('save-file', async (event, options) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: options.title || 'Guardar archivo',
    defaultPath: options.defaultPath,
    filters: options.filters || [{ name: 'Todos', extensions: ['*'] }]
  });
  
  if (!result.canceled && result.filePath) {
    return result.filePath;
  }
  return null;
});

ipcMain.handle('show-message-box', async (event, options) => {
  const result = await dialog.showMessageBox(mainWindow, {
    type: options.type || 'info',
    title: options.title || '',
    message: options.message || '',
    buttons: options.buttons || ['OK'],
    defaultId: options.defaultId || 0,
    cancelId: options.cancelId
  });
  return result.response;
});

ipcMain.handle('launch-minecraft', async (event, options) => {
  try {
    // Verificar token antes de permitir lanzar Minecraft
    if (!isTokenValidated) {
      const status = await checkTokenStatus();
      if (!status.validated) {
        return { success: false, error: 'Token no validado. Por favor, ingresa un token válido.' };
      }
    }
    
    console.log('=== INICIANDO LANZAMIENTO DE MINECRAFT (Python) ===');
    console.log('Opciones recibidas:', JSON.stringify(options, null, 2));
    
    const config = await loadConfig();
    
    // Usar script Python para lanzar Minecraft
    const pythonScript = getPythonScriptPath('launch_minecraft.py');
    
    // Verificar que el script existe
    try {
      await fs.access(pythonScript);
    } catch (e) {
      throw new Error(`Script Python no encontrado: ${pythonScript}`);
    }
    
    // Preparar opciones para Python
    const pythonOptions = {
      username: options.username || config.username || 'Player',
      version: options.version || '1.20.1-forge',
      actualVersionId: options.actualVersionId, // IMPORTANTE: Pasar el ID real de la versión instalada
      ram: config.ram || 2.0,
      resolution: config.resolution || { width: 854, height: 480 },
      fullscreen: config.fullscreen || false
    };
    
    console.log('Ejecutando script Python...');
    console.log('Opciones enviadas a Python:', JSON.stringify(pythonOptions, null, 2));
    
    // Encontrar ejecutable de Python
    let pythonExe;
    try {
      pythonExe = await findPythonExecutable();
      console.log('Usando Python:', pythonExe);
    } catch (pythonError) {
      console.error('Error al encontrar Python:', pythonError);
      throw new Error(`No se pudo encontrar Python instalado en el sistema.\n\n${pythonError.message}\n\nPor favor, instala Python desde https://www.python.org/downloads/ y asegúrate de marcar "Add Python to PATH" durante la instalación.`);
    }
    
    // Ejecutar script Python
    const pythonProcess = spawn(pythonExe, [pythonScript], {
      cwd: __dirname,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    
    // Enviar opciones como JSON
    pythonProcess.stdin.write(JSON.stringify(pythonOptions));
    pythonProcess.stdin.end();
    
    // Capturar salida
    let stdout = '';
    let stderr = '';
    
    pythonProcess.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    
    pythonProcess.stderr.on('data', (data) => {
      stderr += data.toString();
      console.error('[PYTHON STDERR]', data.toString().trim());
    });
    
    // Esperar resultado
    await new Promise((resolve, reject) => {
      pythonProcess.on('close', (code) => {
        if (code !== 0) {
          console.error(`Python script terminó con código: ${code}`);
          console.error('Stderr:', stderr);
          reject(new Error(`Script Python falló con código ${code}: ${stderr}`));
        } else {
          resolve();
        }
      });
      
      pythonProcess.on('error', (error) => {
        console.error('Error ejecutando Python:', error);
        if (error.code === 'ENOENT') {
          reject(new Error(`No se pudo encontrar Python en la ruta: ${pythonExe}\n\nPor favor, asegúrate de que Python esté instalado y agregado al PATH del sistema.\nPuedes descargar Python desde: https://www.python.org/downloads/`));
        } else {
          reject(new Error(`Error ejecutando Python: ${error.message}`));
        }
      });
    });
    
    // Parsear resultado
    let result;
    try {
      result = JSON.parse(stdout);
      console.log('Resultado de Python:', result);
    } catch (e) {
      console.error('Error parseando resultado de Python:', e);
      console.error('Stdout recibido:', stdout);
      throw new Error(`Error parseando resultado: ${e.message}`);
    }
    
    if (!result.success) {
      throw new Error(result.error || 'Error desconocido al lanzar Minecraft');
    }
    
    // Guardar información de sesión
    config.session_start = new Date().toISOString();
    config.last_session = new Date().toISOString();
    config.game_process = result.pid;
    await saveConfig(config);
    
    gameProcess = {
      pid: result.pid,
      startTime: Date.now()
    };
    
    console.log('=== MINECRAFT LANZADO EXITOSAMENTE ===');
    console.log(`PID: ${result.pid}`);
    if (result.stdout_log) {
      console.log(`Log stdout: ${result.stdout_log}`);
    }
    if (result.stderr_log) {
      console.log(`Log stderr: ${result.stderr_log}`);
    }
    
    // Esperar un momento y verificar si el proceso sigue corriendo
    // Si falla inmediatamente, leer el log de error
    await new Promise(resolve => setTimeout(resolve, 2000)); // Esperar 2 segundos
    
    // Verificar si el proceso sigue corriendo
    const checkResult = await new Promise((resolve) => {
      if (os.platform() === 'win32') {
        exec(`tasklist /FI "PID eq ${result.pid}"`).then(({ stdout }) => {
          resolve({ running: stdout.includes(result.pid.toString()) });
        }).catch(() => resolve({ running: false }));
      } else {
        exec(`ps -p ${result.pid}`).then(() => {
          resolve({ running: true });
        }).catch(() => resolve({ running: false }));
      }
    });
    
    if (!checkResult.running && result.stderr_log) {
      // El proceso falló rápidamente, intentar leer el log de error
      try {
        const stderrContent = await fs.readFile(result.stderr_log, 'utf-8');
        if (stderrContent.trim()) {
          console.error('=== ERROR EN MINECRAFT (del log stderr) ===');
          console.error(stderrContent.substring(0, 1000)); // Primeros 1000 caracteres
          // No lanzar error aquí, solo loguear - el proceso ya se lanzó
        }
      } catch (e) {
        // No se pudo leer el log, ignorar
      }
    }
    
    return { 
      success: true, 
      pid: result.pid,
      stdout_log: result.stdout_log,
      stderr_log: result.stderr_log
    };
    
  } catch (error) {
    console.error('=== ERROR AL LANZAR MINECRAFT ===');
    console.error('Mensaje:', error.message);
    console.error('Stack:', error.stack);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('check-process', async (event, pid) => {
  try {
    if (!pid) return { running: false };
    
    // Usar script Python para verificación más robusta
    const pythonScript = getPythonScriptPath('check_minecraft_process.py');
    
    try {
      await fs.access(pythonScript);
    } catch (e) {
      // Fallback al método original si el script no existe
      if (os.platform() === 'win32') {
        const { stdout } = await exec(`tasklist /FI "PID eq ${pid}"`);
        return { running: stdout.includes(pid.toString()) };
      } else {
        const { stdout } = await exec(`ps -p ${pid}`);
        return { running: stdout.includes(pid.toString()) };
      }
    }
    
    // Encontrar ejecutable de Python
    let pythonExe;
    try {
      pythonExe = await findPythonExecutable();
    } catch (pythonError) {
      console.error('Error al encontrar Python:', pythonError);
      // Para check-process, retornar false en lugar de lanzar error
      return { running: false };
    }
    
    // Ejecutar script Python
    const pythonProcess = spawn(pythonExe, [pythonScript], {
      cwd: __dirname,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    
    // Enviar opciones como JSON
    pythonProcess.stdin.write(JSON.stringify({ pid: pid }));
    pythonProcess.stdin.end();
    
    // Capturar salida
    let stdout = '';
    let stderr = '';
    
    pythonProcess.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    
    pythonProcess.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    // Esperar a que termine
    return new Promise((resolve, reject) => {
      pythonProcess.on('close', (code) => {
        try {
          if (stdout.trim()) {
            const result = JSON.parse(stdout.trim());
            return resolve(result);
          } else {
            // Si no hay salida, usar fallback
            if (os.platform() === 'win32') {
              exec(`tasklist /FI "PID eq ${pid}"`).then(({ stdout }) => {
                resolve({ running: stdout.includes(pid.toString()) });
              }).catch(() => resolve({ running: false }));
            } else {
              exec(`ps -p ${pid}`).then(() => {
                resolve({ running: true });
              }).catch(() => resolve({ running: false }));
            }
          }
        } catch (error) {
          console.error('Error al parsear resultado de Python:', error);
          resolve({ running: false });
        }
      });
      
      pythonProcess.on('error', (error) => {
        console.error('Error al ejecutar script Python:', error);
        // Fallback al método original
        if (os.platform() === 'win32') {
          exec(`tasklist /FI "PID eq ${pid}"`).then(({ stdout }) => {
            resolve({ running: stdout.includes(pid.toString()) });
          }).catch(() => {
            resolve({ running: false });
          });
        } else {
          exec(`ps -p ${pid}`).then(() => {
            resolve({ running: true });
          }).catch(() => {
            resolve({ running: false });
          });
        }
      });
    });
  } catch (error) {
    console.error('Error en check-process:', error);
    return { running: false };
  }
});

ipcMain.handle('get-system-info', async () => {
  try {
    const cpuInfo = os.cpus();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    
    let javaVersion = 'No detectado';
    try {
      const { stdout } = await exec('java -version');
      javaVersion = stdout.split('\n')[0] || 'No detectado';
    } catch (e) {
      // Java no encontrado
    }
    
    return {
      platform: os.platform(),
      arch: os.arch(),
      cpuCount: cpuInfo.length,
      totalMemory: totalMem,
      freeMemory: freeMem,
      javaVersion: javaVersion
    };
  } catch (error) {
    return { error: error.message };
  }
});

ipcMain.handle('read-file', async (event, filePath) => {
  try {
    const data = await fs.readFile(filePath, 'utf-8');
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('write-file', async (event, filePath, data) => {
  try {
    await fs.writeFile(filePath, data, 'utf-8');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('read-directory', async (event, dirPath) => {
  try {
    const items = await fs.readdir(dirPath);
    const stats = await Promise.all(
      items.map(async (item) => {
        const itemPath = path.join(dirPath, item);
        const stat = await fs.stat(itemPath);
        return {
          name: item,
          isDirectory: stat.isDirectory(),
          size: stat.size
        };
      })
    );
    return { success: true, items: stats };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('copy-file', async (event, src, dest) => {
  try {
    await fs.copyFile(src, dest);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Copiar carpeta recursivamente
async function copyDirectory(src, dest) {
  try {
    // Crear directorio destino
    await fs.mkdir(dest, { recursive: true });
    
    // Leer contenido del directorio origen
    const items = await fs.readdir(src);
    
    for (const item of items) {
      const srcPath = path.join(src, item);
      const destPath = path.join(dest, item);
      
      const stat = await fs.stat(srcPath);
      
      if (stat.isDirectory()) {
        // Si es directorio, copiar recursivamente
        await copyDirectory(srcPath, destPath);
      } else {
        // Si es archivo, copiar directamente
        await fs.copyFile(srcPath, destPath);
      }
    }
    
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

ipcMain.handle('copy-directory', async (event, src, dest) => {
  try {
    // Resolver rutas absolutas
    const fullSrcPath = path.isAbsolute(src) ? src : path.join(__dirname, src);
    const fullDestPath = path.isAbsolute(dest) ? dest : path.join(__dirname, dest);
    
    // Verificar que el origen existe y es un directorio
    const srcStat = await fs.stat(fullSrcPath);
    if (!srcStat.isDirectory()) {
      return { success: false, error: 'El origen no es un directorio' };
    }
    
    return await copyDirectory(fullSrcPath, fullDestPath);
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Eliminar directorio recursivamente
async function removeDirectory(dirPath) {
  try {
    const items = await fs.readdir(dirPath);
    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      const stat = await fs.stat(itemPath);
      
      if (stat.isDirectory()) {
        // Si es directorio, eliminar recursivamente
        await removeDirectory(itemPath);
      } else {
        // Si es archivo, eliminar directamente
        await fs.unlink(itemPath);
      }
    }
    // Eliminar el directorio vacío
    await fs.rmdir(dirPath);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

ipcMain.handle('delete-file', async (event, filePath) => {
  try {
    // Resolver ruta absoluta
    const fullPath = path.isAbsolute(filePath) ? filePath : path.join(__dirname, filePath);
    
    // Verificar si es directorio o archivo
    const stat = await fs.stat(fullPath);
    
    if (stat.isDirectory()) {
      // Si es directorio, eliminar recursivamente
      return await removeDirectory(fullPath);
    } else {
      // Si es archivo, eliminar directamente
      await fs.unlink(fullPath);
      return { success: true };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('create-directory', async (event, dirPath) => {
  try {
    await fs.mkdir(dirPath, { recursive: true });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Extraer ZIP
// Función auxiliar para buscar archivos .jar recursivamente
async function findJarFiles(dirPath, basePath = dirPath) {
  const jarFiles = [];
  try {
    const items = await fs.readdir(dirPath);
    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      const stat = await fs.stat(itemPath);
      
      if (stat.isDirectory()) {
        // Buscar recursivamente en subdirectorios
        const subJars = await findJarFiles(itemPath, basePath);
        jarFiles.push(...subJars);
      } else if (item.toLowerCase().endsWith('.jar')) {
        // Es un archivo .jar, agregar la ruta relativa
        const relativePath = path.relative(basePath, itemPath);
        jarFiles.push({
          fullPath: itemPath,
          relativePath: relativePath,
          fileName: item
        });
      }
    }
  } catch (error) {
    console.error(`Error al buscar en ${dirPath}:`, error);
  }
  return jarFiles;
}

ipcMain.handle('extract-zip', async (event, zipPath, destPath) => {
  try {
    // Resolver rutas absolutas
    const fullZipPath = path.isAbsolute(zipPath) ? zipPath : path.join(__dirname, zipPath);
    const fullDestPath = path.isAbsolute(destPath) ? destPath : path.join(__dirname, destPath);
    
    console.log(`Extrayendo: ${fullZipPath} -> ${fullDestPath}`);
    
    // Verificar que el archivo ZIP existe
    await fs.access(fullZipPath);
    
    // Asegurar que el directorio destino existe
    await fs.mkdir(fullDestPath, { recursive: true });
    
    // Verificar que el archivo es un ZIP válido antes de extraer
    const zipBuffer = await fs.readFile(fullZipPath);
    const zipSignature = zipBuffer.toString('ascii', 0, 2);
    
    if (zipSignature !== 'PK') {
      // Podría ser HTML de error
      const firstBytes = zipBuffer.toString('utf-8', 0, Math.min(500, zipBuffer.length));
      console.error('Contenido del archivo (primeros 500 bytes):', firstBytes);
      
      if (firstBytes.toLowerCase().includes('<html') || 
          firstBytes.toLowerCase().includes('<!doctype') ||
          firstBytes.toLowerCase().includes('error')) {
        throw new Error('El archivo descargado no es un ZIP válido. El servidor devolvió una página HTML/error. Verifica que la URL sea un enlace directo de descarga de MediaFire.');
      }
      throw new Error(`Archivo no es un ZIP válido. Firma encontrada: "${zipSignature}". El archivo puede estar corrupto o no ser un ZIP.`);
    }
    
    console.log(`Verificado: archivo ZIP válido (${zipBuffer.length} bytes)`);
    
    // Intentar extraer el ZIP con mejor manejo de errores
    let zip;
    try {
      zip = new AdmZip(fullZipPath);
    } catch (error) {
      console.error('Error al crear objeto AdmZip:', error);
      throw new Error(`No se pudo leer el archivo ZIP: ${error.message}. El archivo puede estar corrupto o incompleto.`);
    }
    
    // Verificar que el ZIP tiene entradas válidas
    let zipEntries;
    try {
      zipEntries = zip.getEntries();
      if (zipEntries.length === 0) {
        throw new Error('El archivo ZIP está vacío');
      }
      console.log(`ZIP contiene ${zipEntries.length} entrada(s)`);
    } catch (error) {
      console.error('Error al leer entradas del ZIP:', error);
      throw new Error(`No se pudieron leer las entradas del ZIP: ${error.message}. El archivo puede estar corrupto.`);
    }
    
    // Filtrar solo archivos .jar (omitir directorios y otros archivos)
    const jarEntries = zipEntries.filter(entry => {
      // Verificar que no es un directorio y que termina en .jar
      return !entry.isDirectory && entry.entryName.toLowerCase().endsWith('.jar');
    });
    
    console.log(`Encontrados ${jarEntries.length} archivo(s) .jar en el ZIP (se omitirán ${zipEntries.length - jarEntries.length} archivo(s) no .jar)`);
    
    if (jarEntries.length === 0) {
      throw new Error('No se encontraron archivos .jar en el ZIP');
    }
    
    // Extraer solo los archivos .jar directamente al directorio destino
    let extractedCount = 0;
    for (const entry of jarEntries) {
      try {
        // Obtener solo el nombre del archivo (sin rutas de carpetas)
        const fileName = path.basename(entry.entryName);
        
        // Verificar si ya existe un archivo con el mismo nombre
        let destJarPath = path.join(fullDestPath, fileName);
        let counter = 1;
        while (await fs.access(destJarPath).then(() => true).catch(() => false)) {
          const nameWithoutExt = path.parse(fileName).name;
          const ext = path.parse(fileName).ext;
          destJarPath = path.join(fullDestPath, `${nameWithoutExt}_${counter}${ext}`);
          counter++;
        }
        
        // Extraer solo este archivo .jar
        const entryData = entry.getData();
        await fs.writeFile(destJarPath, entryData);
        console.log(`Extraído: ${fileName} -> ${path.basename(destJarPath)}`);
        extractedCount++;
      } catch (error) {
        console.error(`Error al extraer ${entry.entryName}:`, error);
        // Continuar con el siguiente archivo aunque falle uno
      }
    }
    
    console.log(`Extracción completada: ${extractedCount} archivo(s) .jar extraído(s) de ${jarEntries.length} encontrado(s)`);
    
    return { success: true };
  } catch (error) {
    console.error('Error al extraer ZIP:', error);
    return { success: false, error: error.message };
  }
});

// Descargar archivo desde URL con progreso
ipcMain.handle('download-file', async (event, url, destPath) => {
  try {
    // Resolver ruta absoluta
    const fullDestPath = path.isAbsolute(destPath) ? destPath : path.join(__dirname, destPath);
    
    // Crear directorio si no existe
    const destDir = path.dirname(fullDestPath);
    await fs.mkdir(destDir, { recursive: true });
    
    // Obtener nombre del archivo de la URL o de la ruta
    let fileName = path.basename(fullDestPath);
    // Intentar extraer nombre de la URL si es más descriptivo
    try {
      const urlParts = new URL(url);
      const urlFileName = urlParts.pathname.split('/').pop();
      if (urlFileName && urlFileName.length > 0 && urlFileName !== '/') {
        fileName = urlFileName.split('?')[0]; // Remover query params
      }
    } catch (e) {
      // Si la URL no es válida, usar el nombre de la ruta
    }
    
    console.log(`Descargando: ${url} -> ${fullDestPath}`);
    
    // Descargar con headers apropiados para MediaFire y otros servicios
    console.log('Iniciando descarga desde:', url);
    
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Referer': 'https://www.mediafire.com/',
        'Connection': 'keep-alive'
      },
      redirect: 'follow',
      timeout: 60000
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    // Verificar el tipo de contenido
    const contentType = response.headers.get('content-type') || '';
    const contentLength = response.headers.get('content-length');
    const totalSize = contentLength ? parseInt(contentLength, 10) : null;
    
    console.log(`Content-Type: ${contentType}`);
    console.log(`Content-Length: ${totalSize || 'desconocido'}`);
    
    // Notificar inicio de descarga
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('download-started', { fileName });
    }
    
    // Verificar que el content-type sea apropiado para un ZIP
    if (contentType && !contentType.includes('zip') && !contentType.includes('octet-stream') && !contentType.includes('application/x-zip')) {
      if (contentType.includes('html') || contentType.includes('text')) {
        throw new Error('El servidor devolvió HTML/texto en lugar de un archivo ZIP. Verifica que la URL sea un enlace directo de descarga.');
      }
      console.warn(`Content-Type inesperado: ${contentType}, pero continuando...`);
    }
    
    // Descargar en chunks para mostrar progreso
    const chunks = [];
    let downloadedBytes = 0;
    
    // Usar el body como stream
    const body = response.body;
    if (!body) {
      throw new Error('No se pudo obtener el stream de respuesta');
    }
    
    // Leer el stream usando eventos (compatible con node-fetch v2)
    await new Promise((resolve, reject) => {
      body.on('data', (chunk) => {
        chunks.push(chunk);
        downloadedBytes += chunk.length;
        
        // Reportar progreso si sabemos el tamaño total
        if (totalSize && mainWindow && !mainWindow.isDestroyed()) {
          const percent = (downloadedBytes / totalSize) * 100;
          mainWindow.webContents.send('download-progress', { percent: Math.min(100, percent) });
        } else if (mainWindow && !mainWindow.isDestroyed()) {
          // Si no sabemos el tamaño, mostrar progreso basado en chunks descargados
          const estimatedPercent = Math.min(95, downloadedBytes / 1000000); // Estimación basada en MB
          mainWindow.webContents.send('download-progress', { percent: estimatedPercent });
        }
      });
      
      body.on('end', () => {
        resolve();
      });
      
      body.on('error', (err) => {
        reject(err);
      });
    });
    
    // Combinar todos los chunks
    const buffer = Buffer.concat(chunks);
    
    console.log(`Archivo descargado: ${buffer.length} bytes`);
    
    // Notificar que la descarga terminó
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('download-progress', { percent: 100 });
    }
    
    // Verificar tamaño mínimo
    if (buffer.length < 22) {
      const preview = buffer.toString('utf-8', 0, Math.min(200, buffer.length));
      throw new Error(`Archivo descargado demasiado pequeño (${buffer.length} bytes). Contenido: ${preview.substring(0, 100)}...`);
    }
    
    // Verificar la firma ZIP (PK) al inicio
    const zipSignature = buffer.toString('ascii', 0, 2);
    if (zipSignature !== 'PK') {
      const firstBytes = buffer.toString('utf-8', 0, Math.min(500, buffer.length));
      console.error('Primeros bytes del archivo:', firstBytes.substring(0, 300));
      
      if (firstBytes.toLowerCase().includes('<html') || 
          firstBytes.toLowerCase().includes('<!doctype') || 
          firstBytes.toLowerCase().includes('error') ||
          firstBytes.toLowerCase().includes('not found')) {
        throw new Error('El servidor devolvió una página HTML/error en lugar del archivo ZIP. La URL de MediaFire puede requerir autenticación o estar expirada. Intenta obtener un nuevo enlace de descarga.');
      }
      throw new Error(`Archivo no es un ZIP válido. Firma encontrada: "${zipSignature}". El archivo puede estar corrupto o no ser un ZIP.`);
    }
    
    // Verificar que tiene el END header
    let foundEndHeader = false;
    const searchEnd = Math.min(buffer.length, 65557);
    for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - searchEnd); i--) {
      try {
        const signature = buffer.readUInt32LE(i);
        if (signature === 0x06054b50) {
          foundEndHeader = true;
          console.log(`END header encontrado en posición: ${i}`);
          break;
        }
      } catch (e) {
        // Continuar buscando
      }
    }
    
    if (!foundEndHeader) {
      console.warn('ADVERTENCIA: No se encontró el END header estándar. El archivo puede estar incompleto o corrupto.');
    }
    
    await fs.writeFile(fullDestPath, buffer);
    
    console.log(`Archivo ZIP guardado en: ${fullDestPath} (${buffer.length} bytes)`);
    
    // Notificar que la descarga completó
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('download-complete');
    }
    
    return { success: true };
  } catch (error) {
    console.error('Error al descargar:', error);
    
    // Notificar error
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('download-error', { error: error.message });
    }
    
    return { success: false, error: error.message };
  }
});

// Listar archivos en directorio
ipcMain.handle('list-files', async (event, dirPath, extension) => {
  try {
    const items = await fs.readdir(dirPath);
    const files = [];
    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      const stat = await fs.stat(itemPath);
      if (stat.isFile() && (!extension || item.endsWith(extension))) {
        files.push(item);
      }
    }
    return { success: true, files };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Abrir carpeta en el explorador de archivos
ipcMain.handle('open-folder', async (event, dirPath) => {
  try {
    // Resolver ruta relativa a absoluta si es necesario
    let fullPath = dirPath;
    if (!path.isAbsolute(dirPath)) {
      fullPath = path.join(__dirname, dirPath);
    }
    
    // Verificar que existe
    const stat = await fs.stat(fullPath);
    if (!stat.isDirectory()) {
      return { success: false, error: 'La ruta no es un directorio' };
    }
    
    // Abrir en el explorador
    await shell.openPath(fullPath);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Discord OAuth handlers
let discordAuthWindow = null;
let discordAuthCallback = null;

ipcMain.handle('discord-login', async () => {
  try {
    const result = await new Promise((resolve, reject) => {
      if (discordAuthWindow) {
        discordAuthWindow.focus();
        return reject(new Error('Ya hay una ventana de autenticación abierta'));
      }

      // Verificar que el Client ID esté configurado
      if (DISCORD_CLIENT_ID === 'YOUR_DISCORD_CLIENT_ID') {
        return reject(new Error('Discord Client ID no configurado. Por favor, configura DISCORD_CLIENT_ID en las variables de entorno o en el código.'));
      }

      // Crear ventana para OAuth
      discordAuthWindow = new BrowserWindow({
        width: 500,
        height: 700,
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true
        }
      });

      discordAuthWindow.once('ready-to-show', () => {
        discordAuthWindow.show();
      });

      // Monitorear navegación para capturar el callback
      discordAuthWindow.webContents.on('will-redirect', (event, navigationUrl) => {
        handleDiscordCallback(navigationUrl, resolve, reject);
      });

      discordAuthWindow.webContents.on('did-get-redirect-request', (event, oldUrl, newUrl) => {
        handleDiscordCallback(newUrl, resolve, reject);
      });

      // Interceptar todas las navegaciones para capturar el callback
      discordAuthWindow.webContents.on('did-navigate', (event, navigationUrl) => {
        handleDiscordCallback(navigationUrl, resolve, reject);
      });

      discordAuthWindow.webContents.on('will-navigate', (event, navigationUrl) => {
        handleDiscordCallback(navigationUrl, resolve, reject);
      });

      // Manejar cierre de ventana
      discordAuthWindow.on('closed', () => {
        discordAuthWindow = null;
        // Solo marcar como cancelación si el callback todavía existe (no fue procesado exitosamente)
        if (discordAuthCallback) {
          const callback = discordAuthCallback;
          discordAuthCallback = null;
          console.log('⚠️ Ventana cerrada sin completar autenticación (cancelación del usuario)');
          // Crear error especial para cancelación que no se mostrará como error crítico
          const cancelError = new Error('Autenticación cancelada');
          cancelError.isCancellation = true;
          cancelError.name = 'UserCancellation'; // Cambiar el nombre para que no se loguee como error
          // Rechazar con el error de cancelación (será manejado silenciosamente en el renderer)
          callback.reject(cancelError);
        } else {
          // El callback ya fue procesado, así que la ventana se cerró después de un login exitoso
          console.log('✅ Ventana cerrada después de login exitoso (ignorando evento closed)');
        }
      });

      // Cargar URL de Discord
      discordAuthCallback = { resolve, reject };
      discordAuthWindow.loadURL(DISCORD_AUTH_URL);
    });
    
    return result;
  } catch (error) {
    // Si es una cancelación del usuario, convertirla en un error silencioso
    if (error.isCancellation || error.name === 'UserCancellation' || error.message === 'Autenticación cancelada') {
      // Crear un error sin stack trace para evitar logs innecesarios
      const silentError = Object.create(Error.prototype);
      silentError.message = 'Autenticación cancelada';
      silentError.name = 'UserCancellation';
      silentError.isCancellation = true;
      // No incluir stack trace
      Object.defineProperty(silentError, 'stack', {
        value: '',
        writable: false,
        enumerable: false,
        configurable: false
      });
      throw silentError;
    }
    throw error;
  }
});

async function handleDiscordCallback(url, resolve, reject) {
  try {
    // Verificar si la URL contiene el código de autorización
    if (!url || typeof url !== 'string') return;
    
    // Solo procesar URLs que contengan el callback de Discord
    if (!url.includes('code=') && !url.includes('error=') && !url.includes('localhost:3000')) {
      return; // No es el callback aún
    }
    
    // Buscar el código en la URL (puede estar en diferentes formatos)
    const codeMatch = url.match(/[?&#]code=([^&\s#]+)/);
    const errorMatch = url.match(/[?&#]error=([^&\s#]+)/);
    
    if (errorMatch) {
      const error = decodeURIComponent(errorMatch[1]);
      if (discordAuthWindow) {
        discordAuthWindow.close();
        discordAuthWindow = null;
      }
      if (discordAuthCallback) {
        discordAuthCallback = null;
      }
      
      // Si el error es "access_denied", es una cancelación del usuario
      if (error === 'access_denied') {
        const cancelError = new Error('Autenticación cancelada');
        cancelError.isCancellation = true;
        reject(cancelError);
      } else {
        reject(new Error(`Error de Discord: ${error}`));
      }
      return;
    }
    
    if (!codeMatch) return; // No es el callback aún
    
    const code = decodeURIComponent(codeMatch[1]);
    
    // Limpiar callback ANTES de cerrar la ventana para evitar que el evento 'closed' lo marque como cancelación
    if (discordAuthCallback) {
      discordAuthCallback = null;
    }

    // Cerrar ventana de autenticación
    if (discordAuthWindow) {
      discordAuthWindow.close();
      discordAuthWindow = null;
    }

    // Intercambiar código por token
    try {
      const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: DISCORD_CLIENT_ID,
          client_secret: DISCORD_CLIENT_SECRET,
          grant_type: 'authorization_code',
          code: code,
          redirect_uri: DISCORD_REDIRECT_URI,
        }),
      });

      if (!tokenResponse.ok) {
        const errorText = await tokenResponse.text();
        throw new Error(`Error al obtener token de Discord: ${errorText}`);
      }

      const tokenData = await tokenResponse.json();
      const accessToken = tokenData.access_token;

      // Obtener información del usuario
      const userResponse = await fetch('https://discord.com/api/users/@me', {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      });

      if (!userResponse.ok) {
        throw new Error('Error al obtener información del usuario');
      }

      const userData = await userResponse.json();

      // Formatear avatar URL
      let avatarUrl = null;
      if (userData.avatar) {
        avatarUrl = `https://cdn.discordapp.com/avatars/${userData.id}/${userData.avatar}.png`;
      } else {
        // Avatar por defecto (Discord usa el discriminator para determinar el avatar por defecto)
        const defaultAvatarNum = userData.discriminator ? (parseInt(userData.discriminator) % 5) : 0;
        avatarUrl = `https://cdn.discordapp.com/embed/avatars/${defaultAvatarNum}.png`;
      }

      // Guardar información en la configuración
      const config = await loadConfig();
      config.discord = {
        id: userData.id,
        username: userData.username,
        discriminator: userData.discriminator || '0',
        email: userData.email || null,
        avatar: avatarUrl,
        access_token: accessToken,
        refresh_token: tokenData.refresh_token,
        expires_at: Date.now() + (tokenData.expires_in * 1000),
        logged_in: true
      };
      
      // Crear perfil de usuario con información de Discord
      if (!config.profiles) {
        config.profiles = {};
      }
      
      // Buscar si ya existe un perfil de Discord para este usuario
      let existingProfileName = null;
      for (const [profileName, profile] of Object.entries(config.profiles)) {
        if (profile.discord_id === userData.id || (profile.is_discord && profile.username === userData.username)) {
          existingProfileName = profileName;
          break;
        }
      }
      
      // Nombre del perfil: usar el username de Discord
      const discordUsername = userData.username;
      const profileName = existingProfileName || `Discord - ${discordUsername}`;
      
      // Crear o actualizar el perfil de Discord
      config.profiles[profileName] = {
        username: discordUsername,
        avatar: avatarUrl,
        discord_id: userData.id,
        is_discord: true // Marcar como perfil de Discord
      };
      
      // Establecer este perfil como el perfil actual si no hay uno seleccionado
      // o si el usuario quiere usar Discord como perfil principal
      if (!config.current_profile) {
        config.current_profile = profileName;
        config.username = discordUsername;
      }
      
      await saveConfig(config);

      // El callback ya fue limpiado antes de cerrar la ventana, así que no hay que limpiarlo aquí
      // Pero por seguridad, verificamos que no sea null
      if (!discordAuthCallback) {
        console.log('⚠️ Callback ya fue limpiado (login exitoso)');
      }
      
      resolve({
        success: true,
        user: {
          id: userData.id,
          username: userData.username,
          discriminator: userData.discriminator || '0',
          email: userData.email || null,
          avatar: avatarUrl
        }
      });
    } catch (error) {
      discordAuthCallback = null;
      reject(error);
    }
  } catch (error) {
    // URL no válida o error al parsear - ignorar si no es el callback
    if (error.message && !error.message.includes('Invalid URL')) {
      console.error('Error en callback de Discord:', error);
    }
  }
}

ipcMain.handle('discord-logout', async () => {
  try {
    const config = await loadConfig();
    if (config.discord) {
      delete config.discord;
      await saveConfig(config);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Verificar si estamos en modo desarrollo
ipcMain.handle('is-dev-mode', () => {
  return isDevMode;
});

// Resetear aplicación a estado inicial
// Nota: Este handler IPC es para el botón de UI (solo visible en modo dev)
// Para resetear desde línea de comandos, usar: npm run reset o node reset-app.js
ipcMain.handle('reset-app', async () => {
  try {
    // Limpiar variable global de autenticación si existe
    if (typeof AUTH_TOKEN !== 'undefined') {
      AUTH_TOKEN = null;
    }
    
    // Cerrar sesión de Discord si está iniciada (limpiar del config antes de eliminar)
    try {
      const config = await loadConfig();
      if (config.discord) {
        delete config.discord;
      }
      // También limpiar datos de autenticación si existen
      if (config.authToken) {
        delete config.authToken;
      }
      if (config.authUser) {
        delete config.authUser;
      }
      // Guardar config limpia antes de eliminar (por si acaso hay algún error al eliminar)
      await saveConfig(config);
    } catch (error) {
      // Si no se puede cargar el config, no es problema, lo eliminaremos de todas formas
      console.log('No se pudo cargar config para limpiar (continuando con eliminación):', error.message);
    }
    
    // Eliminar archivos de datos
    const filesToDelete = [configFile, usedTokensFile, validTokensFile];
    for (const file of filesToDelete) {
      try {
        await fs.unlink(file);
        console.log(`Archivo eliminado: ${file}`);
      } catch (error) {
        // Si el archivo no existe, no es un error
        if (error.code !== 'ENOENT') {
          console.error(`Error al eliminar ${file}:`, error);
        }
      }
    }
    
    console.log('✅ Aplicación reseteada correctamente');
    return { success: true };
  } catch (error) {
    console.error('Error al resetear aplicación:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-discord-user', async () => {
  try {
    const config = await loadConfig();
    if (config.discord && config.discord.logged_in) {
      // Verificar si el token expiró
      if (config.discord.expires_at && Date.now() >= config.discord.expires_at) {
        // Intentar refrescar el token
        try {
          const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              client_id: DISCORD_CLIENT_ID,
              client_secret: DISCORD_CLIENT_SECRET,
              grant_type: 'refresh_token',
              refresh_token: config.discord.refresh_token,
            }),
          });

          if (tokenResponse.ok) {
            const tokenData = await tokenResponse.json();
            config.discord.access_token = tokenData.access_token;
            config.discord.refresh_token = tokenData.refresh_token;
            config.discord.expires_at = Date.now() + (tokenData.expires_in * 1000);
            await saveConfig(config);
          } else {
            // Token no se pudo refrescar, requerir nuevo login
            delete config.discord;
            await saveConfig(config);
            return { success: false, logged_in: false };
          }
        } catch (error) {
          console.error('Error al refrescar token:', error);
          delete config.discord;
          await saveConfig(config);
          return { success: false, logged_in: false };
        }
      }

      return {
        success: true,
        logged_in: true,
        user: {
          id: config.discord.id,
          username: config.discord.username,
          discriminator: config.discord.discriminator,
          email: config.discord.email,
          avatar: config.discord.avatar
        }
      };
    }
    return { success: false, logged_in: false };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Desactivar hardware acceleration para evitar errores de GPU
// DEBE ser llamado ANTES de app.whenReady()
app.disableHardwareAcceleration();

// Sincronización automática de tokens al iniciar
async function autoSyncTokens() {
  try {
    console.log('🔄 Iniciando sincronización automática de tokens...');
    const syncedTokens = await syncTokensFromServer();
    if (syncedTokens && syncedTokens.length > 0) {
      console.log(`✅ Sincronización automática completada: ${syncedTokens.length} tokens disponibles`);
    } else {
      console.log('⚠️ No se pudieron sincronizar tokens, usando cache local');
    }
  } catch (error) {
    console.error('Error en sincronización automática:', error);
  }
}

// App lifecycle
app.whenReady().then(async () => {
  // Mostrar splash screen primero
  const splashWindow = createSplashWindow();
  
  // Asegurar que el directorio AppData existe al iniciar
  await ensureAppDataDirectory();
  
  // Cargar configuración del servidor de tokens
  await loadTokenServerConfig();
  
  // Cargar token de autenticación si existe
  try {
    const config = await loadConfig();
    if (config.authToken) {
      AUTH_TOKEN = config.authToken;
      console.log('✅ Token de autenticación cargado');
    }
  } catch (error) {
    console.error('Error al cargar token de autenticación:', error);
  }
  
  // Sincronizar tokens automáticamente al iniciar
  autoSyncTokens();
  
  // Sincronizar periódicamente cada 5 minutos
  setInterval(() => {
    autoSyncTokens();
  }, 5 * 60 * 1000); // 5 minutos
  
  // Esperar 1 segundo antes de crear la ventana principal
  setTimeout(() => {
    createWindow();
    
    // Cerrar splash screen cuando la ventana principal esté lista
    mainWindow.once('ready-to-show', () => {
      setTimeout(() => {
        if (splashWindow && !splashWindow.isDestroyed()) {
          splashWindow.close();
        }
      }, 100);
    });
  }, 1000); // 1 segundo

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Handler para relanzar la aplicación
ipcMain.handle('relaunch-app', () => {
  app.relaunch();
  app.exit(0);
});

// Handler para cerrar la ventana
ipcMain.handle('close-window', () => {
  if (mainWindow) {
    mainWindow.close();
  }
});

// Limpiar procesos al cerrar
app.on('before-quit', () => {
  if (gameProcess) {
    try {
      if (os.platform() === 'win32') {
        spawn('taskkill', ['/F', '/PID', gameProcess.pid.toString()]);
      } else {
        process.kill(gameProcess.pid);
      }
    } catch (error) {
      console.error('Error al cerrar proceso:', error);
    }
  }
});

