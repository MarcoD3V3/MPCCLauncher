#!/usr/bin/env python3
"""
Script Python para lanzar Minecraft
Se comunica con Electron mediante JSON por stdin/stdout
"""

import sys
import json
import subprocess
import os
import datetime
import minecraft_launcher_lib
from pathlib import Path

# Función helper para obtener el directorio de datos de la aplicación en AppData\Roaming
def get_app_data_directory():
    """Obtiene el directorio AppData\Roaming\.MPCCLauncher"""
    if os.name == 'nt':  # Windows
        app_data = os.getenv('APPDATA')
        if app_data:
            return Path(app_data) / '.MPCCLauncher'
    # Fallback para otros sistemas (aunque no debería usarse)
    return Path.home() / 'AppData' / 'Roaming' / '.MPCCLauncher'

# Directorios
app_data_dir = get_app_data_directory()
config_file = app_data_dir / "launcher_config.json"

def get_minecraft_directory(version_id):
    """Obtiene el directorio de Minecraft específico para una versión"""
    app_data_dir = get_app_data_directory()
    
    # Si es la versión con datapack, usar nombres de carpeta descriptivos
    if version_id == '1.20.1-forge-datapack':
        return app_data_dir / "pi polla con cebolla"
    if version_id == '1.20.1-forge-mipolla-con-cebolla':
        return app_data_dir / "mi polla con cebolla2"
    
    # Extraer el ID base de la versión (ej: "1.12.2-forge-14.23.5.2860" -> "1.12.2-forge")
    # Esto es necesario porque las versiones se instalan por versión base, no por ID completo
    version_base = version_id
    if '-forge-' in version_id:
        # Si tiene número de versión de Forge, extraer solo la parte base
        parts = version_id.split('-forge-')
        if len(parts) > 1:
            version_base = parts[0] + '-forge'
    elif version_id.count('-forge') > 1:
        # Si tiene múltiples "-forge", tomar solo hasta el primero
        idx = version_id.find('-forge') + 6  # 6 es la longitud de "-forge"
        version_base = version_id[:idx]
    
    # Limpiar el ID de versión para usar como nombre de carpeta
    safe_version = version_base.replace('/', '_').replace('\\', '_')
    return app_data_dir / f"minecraft_launcher_{safe_version}"

def load_config():
    """Carga la configuración desde el archivo JSON"""
    try:
        if config_file.exists():
            with open(config_file, 'r', encoding='utf-8') as f:
                return json.load(f)
    except Exception as e:
        print(f"Error al cargar configuración: {e}", file=sys.stderr)
    
    return {
        'username': 'Player',
        'ram': 2.0,
        'resolution': {'width': 854, 'height': 480},
        'fullscreen': False
    }

def launch_minecraft(options):
    """Lanza Minecraft usando minecraft-launcher-lib"""
    try:
        # Leer configuración
        config = load_config()
        
        # Obtener parámetros
        username = options.get('username', config.get('username', 'Player'))
        version = options.get('version', '1.20.1-forge')  # Este es el ID del perfil/datapack
        actual_version_id = options.get('actualVersionId')  # ID real de la versión instalada (ej: 1.20.1-forge-47.4.5)
        ram = options.get('ram', config.get('ram', 2.0))
        resolution = options.get('resolution', config.get('resolution', {'width': 854, 'height': 480}))
        fullscreen = options.get('fullscreen', config.get('fullscreen', False))
        
        # IMPORTANTE: Obtener directorio usando SIEMPRE get_minecraft_directory
        # Esto asegura que cada perfil use su propio directorio aislado con nombres consistentes
        minecraft_directory = get_minecraft_directory(version)
        print(f"=== LANZAMIENTO DE MINECRAFT ===", file=sys.stderr)
        print(f"Perfil/Datapack seleccionado: {version}", file=sys.stderr)
        print(f"ID real de versión instalada: {actual_version_id}", file=sys.stderr)
        print(f"Directorio de juego (gameDir): {minecraft_directory}", file=sys.stderr)
        
        # Verificar que el directorio existe y tiene la estructura correcta
        versions_dir = minecraft_directory / "versions"
        if not versions_dir.exists():
            # Si es un datapack, no permitir fallback - debe estar instalado
            if version in ['1.20.1-forge-datapack', '1.20.1-forge-mipolla-con-cebolla']:
                print(f"ERROR: Datapack '{version}' no está instalado. Por favor instálalo primero.", file=sys.stderr)
                return {
                    'success': False,
                    'error': f"El datapack '{version}' no está instalado. Por favor instálalo primero."
                }
            else:
                # Para versiones normales, permitir fallback al directorio antiguo
                app_data_dir = get_app_data_directory()
                old_directory = app_data_dir / "minecraft_launcher"
                old_versions_dir = old_directory / "versions"
                if old_versions_dir.exists():
                    version_folders_old = [f.name for f in old_versions_dir.iterdir() if f.is_dir()]
                    for vfolder in version_folders_old:
                        if version.lower() in vfolder.lower() or (actual_version_id and actual_version_id.lower() in vfolder.lower()):
                            print(f"Versión encontrada en directorio antiguo, usando: {old_directory}", file=sys.stderr)
                            minecraft_directory = old_directory
                            break
        
        # Asegurar que el directorio existe y tiene la estructura necesaria
        minecraft_directory.mkdir(parents=True, exist_ok=True)
        mods_dir = minecraft_directory / "mods"
        mods_dir.mkdir(parents=True, exist_ok=True)
        print(f"Directorio de mods: {mods_dir}", file=sys.stderr)
        
        # Configurar RAM (solo valores enteros)
        ram_value = float(ram)
        ram_max_gb = int(round(ram_value))
        ram_min_gb = max(1, int(round(ram_value / 2)))
        
        ram_max = f"-Xmx{ram_max_gb}G"
        ram_min = f"-Xms{ram_min_gb}G"
        
        # Preparar argumentos del juego
        game_args = []
        if fullscreen:
            game_args.append('--fullscreen')
        else:
            game_args.extend([
                '--width', str(resolution.get('width', 854)),
                '--height', str(resolution.get('height', 480))
            ])
        
        # Opciones para minecraft-launcher-lib
        launch_options = {
            'username': username,
            'uuid': '',
            'token': '',
            'jvArguments': [ram_min, ram_max],
            'launcherVersion': "1.0",
            'customResolution': not fullscreen
        }
        
        # Solo agregar resolución si no está en modo fullscreen
        if not fullscreen:
            launch_options['resolutionWidth'] = str(resolution.get('width', 854))
            launch_options['resolutionHeight'] = str(resolution.get('height', 480))
        
        # Determinar qué versión usar para el comando de lanzamiento
        # IMPORTANTE: Siempre buscar la versión instalada real en el directorio correcto
        version_for_command = None
        
        # Verificar que el directorio de versions existe
        versions_dir = minecraft_directory / "versions"
        if versions_dir.exists():
            version_folders = [f.name for f in versions_dir.iterdir() if f.is_dir()]
            
            # Si tenemos actual_version_id, usarlo directamente si existe en el directorio
            if actual_version_id:
                if actual_version_id in version_folders:
                    version_for_command = actual_version_id
                    print(f"Usando actual_version_id encontrado en directorio: {version_for_command}", file=sys.stderr)
            
            # Si no se encontró con actual_version_id, buscar por patrón
            if not version_for_command:
                # Extraer versión base (ej: "1.12.2" de "1.12.2-forge")
                version_base = version.split('-')[0]
                
                # Buscar versión que coincida con la base y contenga "forge"
                for vfolder in version_folders:
                    vfolder_lower = vfolder.lower()
                    if version_base in vfolder and 'forge' in vfolder_lower:
                        # Verificar que tiene el archivo JSON necesario
                        json_file = versions_dir / vfolder / f"{vfolder}.json"
                        if json_file.exists():
                            version_for_command = vfolder
                            print(f"Versión encontrada para '{version}': {version_for_command}", file=sys.stderr)
                            break
        
        # Si aún no se encontró, usar actual_version_id si está disponible (como último recurso)
        if not version_for_command:
            if actual_version_id:
                version_for_command = actual_version_id
                print(f"Usando actual_version_id como último recurso: {version_for_command}", file=sys.stderr)
            else:
                # Último recurso: usar el version base
                version_for_command = version
                print(f"ADVERTENCIA: Usando version base como último recurso: {version_for_command}", file=sys.stderr)
        
        if not version_for_command:
            return {
                'success': False,
                'error': f'No se pudo encontrar la versión instalada para "{version}" en el directorio {minecraft_directory}'
            }
        
        print(f"Comando de lanzamiento usando versión: {version_for_command}", file=sys.stderr)
        print(f"Directorio de juego (gameDir): {minecraft_directory}", file=sys.stderr)
        
        # Obtener comando de Minecraft usando la versión encontrada
        minecraft_command = minecraft_launcher_lib.command.get_minecraft_command(
            version_for_command, str(minecraft_directory), launch_options
        )
        
        # Asegurar que los argumentos de RAM estén presentes
        command_final = []
        xmx_encontrado = False
        xms_encontrado = False
        
        for arg in minecraft_command:
            if arg.startswith("-Xmx"):
                command_final.append(ram_max)
                xmx_encontrado = True
            elif arg.startswith("-Xms"):
                command_final.append(ram_min)
                xms_encontrado = True
            else:
                command_final.append(arg)
        
        # Si no se encontraron, agregarlos
        if not xmx_encontrado or not xms_encontrado:
            for i, arg in enumerate(command_final):
                if "java" in arg.lower() and i + 1 < len(command_final):
                    if not xms_encontrado:
                        command_final.insert(i + 1, ram_min)
                        xms_encontrado = True
                    if not xmx_encontrado:
                        idx = i + 2 if xms_encontrado else i + 1
                        command_final.insert(idx, ram_max)
                        xmx_encontrado = True
                    break
        
        # Ejecutar Minecraft con el directorio de juego específico de la versión
        # IMPORTANTE: Siempre usar el directorio del perfil/datapack, sobrescribiendo cualquier --gameDir existente
        game_dir_arg = f'--gameDir={minecraft_directory}'
        
        # Buscar si ya existe --gameDir en el comando y eliminarlo
        for i, arg in enumerate(command_final):
            if arg.startswith('--gameDir'):
                command_final.pop(i)
                print(f"Eliminado --gameDir existente del comando", file=sys.stderr)
                break
        
        # Agregar el --gameDir correcto del perfil
        # IMPORTANTE: --gameDir debe ir DESPUÉS de la clase principal, no antes
        # Buscar la clase principal (normalmente contiene "Main" o "BootstrapLauncher" o "Launcher")
        main_class_index = -1
        for i, arg in enumerate(command_final):
            # La clase principal no empieza con - y no es una ruta de archivo
            # Típicamente es algo como "net.minecraft.client.main.Main" o "cpw.mods.bootstraplauncher.BootstrapLauncher"
            if (not arg.startswith('-') and 
                not arg.startswith('/') and 
                not arg.startswith('C:') and
                not arg.startswith('\\') and
                '.' in arg and
                ('Main' in arg or 'Launcher' in arg or 'Bootstrap' in arg)):
                main_class_index = i
                break
        
        if main_class_index >= 0:
            # Insertar --gameDir después de la clase principal
            command_final.insert(main_class_index + 1, game_dir_arg)
            print(f"Agregado --gameDir={minecraft_directory} después de la clase principal (índice {main_class_index + 1})", file=sys.stderr)
        else:
            # Si no encontramos la clase principal, buscar el primer argumento que empiece con --
            # pero que NO sea un argumento de JVM (no empiece con -X, -D, -cp, -classpath)
            inserted = False
            for i, arg in enumerate(command_final):
                if (arg.startswith('--') and 
                    not arg.startswith('-X') and
                    not arg.startswith('-D') and
                    arg not in ['-cp', '-classpath']):
                    command_final.insert(i, game_dir_arg)
                    inserted = True
                    print(f"Agregado --gameDir={minecraft_directory} antes del primer argumento de Minecraft (índice {i})", file=sys.stderr)
                    break
            
            if not inserted:
                # Último recurso: agregarlo al final
                command_final.append(game_dir_arg)
                print(f"Agregado --gameDir={minecraft_directory} al final del comando", file=sys.stderr)
        
        # Crear archivos de log para capturar errores
        log_dir = minecraft_directory / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        
        # Archivos de log con timestamp
        timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        stdout_log = log_dir / f"minecraft_stdout_{timestamp}.log"
        stderr_log = log_dir / f"minecraft_stderr_{timestamp}.log"
        
        # Abrir archivos de log
        stdout_file = open(stdout_log, 'w', encoding='utf-8', errors='replace')
        stderr_file = open(stderr_log, 'w', encoding='utf-8', errors='replace')
        
        print(f"Logs de Minecraft:", file=sys.stderr)
        print(f"  stdout: {stdout_log}", file=sys.stderr)
        print(f"  stderr: {stderr_log}", file=sys.stderr)
        
        # Ejecutar Minecraft - redirigir salida a archivos de log
        # No usar PIPE para evitar bloqueos, usar archivos directamente
        try:
            process = subprocess.Popen(
                command_final,
                cwd=str(minecraft_directory),
                stdout=stdout_file,
                stderr=stderr_file,
                text=True,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name == 'nt' else 0
            )
            
            # Cerrar referencias a los archivos (el proceso los mantendrá abiertos)
            stdout_file.close()
            stderr_file.close()
            
            # Retornar resultado
            return {
                'success': True,
                'pid': process.pid,
                'command': ' '.join(command_final[:10]) + '...',  # Solo primeros 10 para logging
                'stdout_log': str(stdout_log),
                'stderr_log': str(stderr_log)
            }
        except Exception as launch_error:
            # Cerrar archivos si hay error al lanzar
            stdout_file.close()
            stderr_file.close()
            raise launch_error
        
    except Exception as e:
        return {
            'success': False,
            'error': str(e),
            'error_type': type(e).__name__
        }

def main():
    """Función principal - lee JSON de stdin y escribe resultado a stdout"""
    try:
        # Leer entrada JSON
        input_data = sys.stdin.read()
        if not input_data:
            result = {
                'success': False,
                'error': 'No se recibió ningún dato'
            }
        else:
            options = json.loads(input_data)
            result = launch_minecraft(options)
        
        # Escribir resultado como JSON
        print(json.dumps(result, ensure_ascii=False))
        
    except json.JSONDecodeError as e:
        error_result = {
            'success': False,
            'error': f'Error al parsear JSON: {str(e)}',
            'error_type': 'JSONDecodeError'
        }
        print(json.dumps(error_result, ensure_ascii=False))
        sys.exit(1)
        
    except Exception as e:
        error_result = {
            'success': False,
            'error': str(e),
            'error_type': type(e).__name__
        }
        print(json.dumps(error_result, ensure_ascii=False))
        sys.exit(1)

if __name__ == "__main__":
    main()

