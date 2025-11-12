#!/usr/bin/env node
/**
 * Script para resetear la aplicación a su estado inicial
 * Elimina todos los archivos de configuración y datos guardados
 * 
 * Uso:
 *   node reset-app.js
 *   npm run reset
 */

const fs = require('fs').promises;
const path = require('path');
const os = require('os');

// Función helper para obtener el directorio de datos de la aplicación en AppData\Roaming
function getAppDataDirectory() {
  const appDataPath = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appDataPath, '.MPCCLauncher');
}

// Archivos a eliminar (ahora en AppData)
const appDataDir = getAppDataDirectory();
const configFile = path.join(appDataDir, 'launcher_config.json');
const usedTokensFile = path.join(appDataDir, 'used_tokens.json');
const validTokensFile = path.join(appDataDir, 'valid_tokens.json');

async function resetApp() {
  console.log('🔄 Iniciando reset de la aplicación...\n');
  
  const filesToDelete = [
    { path: configFile, name: 'Configuración del launcher' },
    { path: usedTokensFile, name: 'Tokens usados' },
    { path: validTokensFile, name: 'Tokens válidos' }
  ];
  
  let deletedCount = 0;
  let errorCount = 0;
  
  for (const file of filesToDelete) {
    try {
      await fs.unlink(file.path);
      console.log(`✅ Eliminado: ${file.name} (${path.basename(file.path)})`);
      deletedCount++;
    } catch (error) {
      if (error.code === 'ENOENT') {
        console.log(`⚠️  No encontrado: ${file.name} (${path.basename(file.path)})`);
      } else {
        console.error(`❌ Error al eliminar ${file.name}:`, error.message);
        errorCount++;
      }
    }
  }
  
  console.log('\n' + '='.repeat(50));
  if (errorCount === 0) {
    console.log(`✅ Reset completado exitosamente!`);
    console.log(`   Archivos eliminados: ${deletedCount}`);
    console.log('\n💡 La aplicación se ha reseteado a su estado inicial.');
    console.log('   Todos los datos guardados han sido eliminados:');
    console.log('   - Configuración del launcher');
    console.log('   - Sesión de Discord (si estaba iniciada)');
    console.log('   - Tokens de autenticación');
    console.log('   - Tokens usados y válidos');
    console.log('\n🚀 La próxima vez que ejecutes la app, estará como recién instalada.');
  } else {
    console.log(`⚠️  Reset completado con ${errorCount} error(es)`);
    console.log(`   Archivos eliminados: ${deletedCount}`);
  }
  console.log('='.repeat(50));
}

// Ejecutar reset
resetApp().catch(error => {
  console.error('\n❌ Error fatal al resetear la aplicación:', error);
  process.exit(1);
});

