#!/usr/bin/env python3
"""
Script Python para instalar versiones de Minecraft con Forge
Se comunica con Electron mediante JSON por stdin/stdout
"""

import sys
import json
import os
import minecraft_launcher_lib
from pathlib import Path
import zipfile

# Función helper para obtener el directorio de datos de la aplicación en AppData\Roaming
def get_app_data_directory():
    """Obtiene el directorio AppData\Roaming\.MPCCLauncher"""
    if os.name == 'nt':  # Windows
        app_data = os.getenv('APPDATA')
        if app_data:
            return Path(app_data) / '.MPCCLauncher'
    # Fallback para otros sistemas (aunque no debería usarse)
    return Path.home() / 'AppData' / 'Roaming' / '.MPCCLauncher'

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

def create_datapack(minecraft_directory, datapack_name="pi polla con cebolla"):
    """Crea un datapack para la versión específica"""
    try:
        # Crear directorio de saves si no existe
        saves_dir = minecraft_directory / "saves"
        saves_dir.mkdir(parents=True, exist_ok=True)
        
        # Crear un mundo por defecto o usar uno existente
        world_dir = saves_dir / "world"
        world_dir.mkdir(parents=True, exist_ok=True)
        
        # Crear directorio de datapacks
        datapacks_dir = world_dir / "datapacks"
        datapacks_dir.mkdir(parents=True, exist_ok=True)
        
        # Crear directorio del datapack
        datapack_dir = datapacks_dir / datapack_name
        datapack_dir.mkdir(parents=True, exist_ok=True)
        
        # Crear archivo pack.mcmeta
        pack_meta = {
            "pack": {
                "pack_format": 15,  # Formato para 1.20.1
                "description": "Datapack pi polla con cebolla"
            }
        }
        
        pack_meta_file = datapack_dir / "pack.mcmeta"
        with open(pack_meta_file, 'w', encoding='utf-8') as f:
            json.dump(pack_meta, f, indent=4, ensure_ascii=False)
        
        # Crear estructura básica del datapack
        data_dir = datapack_dir / "data"
        data_dir.mkdir(parents=True, exist_ok=True)
        
        # Crear un namespace basado en el nombre del datapack
        if datapack_name == "mipolla con cebolla":
            namespace = "mipollaconcebolla"
        else:
            namespace = "pipollaconcebolla"
        
        namespace_dir = data_dir / namespace
        namespace_dir.mkdir(parents=True, exist_ok=True)
        
        # Crear carpeta de funciones como ejemplo
        functions_dir = namespace_dir / "functions"
        functions_dir.mkdir(parents=True, exist_ok=True)
        
        # Crear una función de ejemplo
        example_function = functions_dir / "init.mcfunction"
        with open(example_function, 'w', encoding='utf-8') as f:
            f.write(f"# Función de ejemplo del datapack {datapack_name}\n")
            f.write(f"say ¡Datapack {datapack_name} cargado!\n")
        
        print(f"Datapack '{datapack_name}' creado exitosamente en {datapack_dir}", file=sys.stderr)
        
    except Exception as e:
        print(f"Error al crear datapack: {e}", file=sys.stderr)
        # No lanzar excepción para no interrumpir la instalación

def install_minecraft_version(version_id):
    """Instala una versión de Minecraft con Forge"""
    try:
        # Extraer versión base (ej: "1.20.1" o "1.12.2")
        version_base = version_id.split('-')[0]
        
        # Obtener directorio específico para esta versión
        # IMPORTANTE: Usar siempre get_minecraft_directory para asegurar nombres consistentes
        minecraft_directory = get_minecraft_directory(version_id)
        
        print(f"=== INSTALACIÓN DE VERSIÓN ===", file=sys.stderr)
        print(f"Versión ID: {version_id}", file=sys.stderr)
        print(f"Directorio de instalación: {minecraft_directory}", file=sys.stderr)
        
        # Asegurar que el directorio existe
        os.makedirs(minecraft_directory, exist_ok=True)
        
        # Verificar que no hay carpetas duplicadas anidadas incorrectamente
        # Si el directorio padre tiene el mismo nombre, algo está mal
        parent_dir = minecraft_directory.parent
        if parent_dir.name == minecraft_directory.name:
            print(f"ADVERTENCIA: Posible carpeta anidada incorrecta detectada", file=sys.stderr)
        
        # Paso 1: Instalar versión base de Minecraft
        print(json.dumps({
            'status': 'installing_base',
            'message': f'Instalando Minecraft {version_base}...',
            'progress': 25
        }), flush=True)
        
        minecraft_launcher_lib.install.install_minecraft_version(
            version_base, 
            str(minecraft_directory)
        )
        
        # Paso 2: Encontrar versión de Forge disponible
        print(json.dumps({
            'status': 'finding_forge',
            'message': f'Buscando versión de Forge para {version_base}...',
            'progress': 50
        }), flush=True)
        
        forge_versions = minecraft_launcher_lib.forge.find_forge_version(version_base)
        
        if not forge_versions:
            raise Exception(f'No se encontró versión de Forge para {version_base}')
        
        # Paso 3: Instalar Forge
        print(json.dumps({
            'status': 'installing_forge',
            'message': f'Instalando Forge para {version_base}...',
            'progress': 75
        }), flush=True)
        
        forge_version_id = minecraft_launcher_lib.forge.install_forge_version(
            forge_versions,
            str(minecraft_directory)
        )
        
        # Verificar que la instalación fue exitosa
        if not forge_version_id:
            # Si install_forge_version retorna None, buscar la versión instalada manualmente
            versions_dir = minecraft_directory / "versions"
            if versions_dir.exists():
                # Buscar la carpeta de versión que coincida con el patrón
                for version_folder in versions_dir.iterdir():
                    if version_folder.is_dir() and version_base in version_folder.name and "forge" in version_folder.name.lower():
                        forge_version_id = version_folder.name
                        break
            
            if not forge_version_id:
                raise Exception(f'La instalación de Forge no retornó un ID de versión. Versión buscada: {version_base}')
        
        # Verificar que los archivos realmente existen
        versions_dir = minecraft_directory / "versions" / forge_version_id
        if not versions_dir.exists():
            raise Exception(f'La carpeta de versión no existe después de la instalación: {forge_version_id}')
        
        json_file = versions_dir / f"{forge_version_id}.json"
        if not json_file.exists():
            raise Exception(f'El archivo JSON de versión no existe: {json_file}')
        
        # Crear directorio de mods si no existe
        mods_dir = minecraft_directory / "mods"
        mods_dir.mkdir(parents=True, exist_ok=True)
        print(f"Directorio de mods creado/verificado: {mods_dir}", file=sys.stderr)
        
        # Paso 4: Si es la versión con datapack, crear el datapack
        if version_id == '1.20.1-forge-datapack':
            print(json.dumps({
                'status': 'creating_datapack',
                'message': 'Creando datapack "pi polla con cebolla"...',
                'progress': 90
            }), flush=True)
            create_datapack(minecraft_directory, 'pi polla con cebolla')
        elif version_id == '1.20.1-forge-mipolla-con-cebolla':
            print(json.dumps({
                'status': 'creating_datapack',
                'message': 'Creando datapack "mipolla con cebolla"...',
                'progress': 90
            }), flush=True)
            create_datapack(minecraft_directory, 'mipolla con cebolla')
        
        # Paso 5: Completado
        print(json.dumps({
            'status': 'completed',
            'message': f'Instalación completada: {forge_version_id}',
            'progress': 100,
            'version_id': forge_version_id
        }), flush=True)
        
        return {
            'success': True,
            'version_id': forge_version_id,
            'message': f'Versión {forge_version_id} instalada correctamente'
        }
        
    except Exception as e:
        error_msg = str(e)
        print(json.dumps({
            'status': 'error',
            'message': f'Error: {error_msg}',
            'progress': 0
        }), flush=True)
        
        return {
            'success': False,
            'error': error_msg,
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
            version_id = options.get('version', '1.20.1-forge')
            result = install_minecraft_version(version_id)
        
        # Escribir resultado final como JSON
        print(json.dumps(result, ensure_ascii=False), flush=True)
        
    except json.JSONDecodeError as e:
        error_result = {
            'success': False,
            'error': f'Error al parsear JSON: {str(e)}',
            'error_type': 'JSONDecodeError'
        }
        print(json.dumps(error_result, ensure_ascii=False), flush=True)
        sys.exit(1)
        
    except Exception as e:
        error_result = {
            'success': False,
            'error': str(e),
            'error_type': type(e).__name__
        }
        print(json.dumps(error_result, ensure_ascii=False), flush=True)
        sys.exit(1)

if __name__ == "__main__":
    main()

