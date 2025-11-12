#!/usr/bin/env python3
"""
Script Python para verificar si un proceso de Minecraft está corriendo
Se comunica con Electron mediante JSON por stdin/stdout
"""

import sys
import json
import os
import subprocess

def check_process_by_pid(pid):
    """Verifica si un proceso está corriendo por su PID"""
    try:
        if os.name == 'nt':  # Windows
            # Usar tasklist para verificar
            result = subprocess.run(
                ['tasklist', '/FI', f'PID eq {pid}'],
                capture_output=True,
                text=True,
                timeout=5
            )
            # Si el proceso existe, tasklist mostrará el PID
            return pid in result.stdout
        else:  # Linux/Mac
            # Usar ps para verificar
            result = subprocess.run(
                ['ps', '-p', str(pid)],
                capture_output=True,
                text=True,
                timeout=5
            )
            return result.returncode == 0
    except Exception:
        return False

def check_minecraft_processes():
    """Busca procesos de Minecraft corriendo (Java con Minecraft)"""
    try:
        if os.name == 'nt':  # Windows
            # Buscar procesos Java que contengan "minecraft" o "forge"
            result = subprocess.run(
                ['tasklist', '/FI', 'IMAGENAME eq java.exe', '/FO', 'CSV'],
                capture_output=True,
                text=True,
                timeout=5
            )
            # Buscar en la salida procesos relacionados con Minecraft
            output = result.stdout.lower()
            minecraft_keywords = ['minecraft', 'forge', 'net.minecraft', 'cpw.mods']
            return any(keyword in output for keyword in minecraft_keywords)
        else:  # Linux/Mac
            # Buscar procesos Java relacionados con Minecraft
            result = subprocess.run(
                ['ps', 'aux'],
                capture_output=True,
                text=True,
                timeout=5
            )
            output = result.stdout.lower()
            minecraft_keywords = ['minecraft', 'forge', 'net.minecraft', 'cpw.mods']
            return any(keyword in output for keyword in minecraft_keywords)
    except Exception:
        return False

def main():
    """Función principal - lee JSON de stdin y escribe resultado a stdout"""
    try:
        # Leer entrada JSON
        input_data = sys.stdin.read()
        if not input_data:
            result = {
                'running': False,
                'error': 'No se recibió ningún dato'
            }
        else:
            options = json.loads(input_data)
            pid = options.get('pid')
            
            if pid:
                # Verificar por PID específico
                running = check_process_by_pid(pid)
                result = {
                    'running': running,
                    'pid': pid,
                    'method': 'pid'
                }
            else:
                # Buscar cualquier proceso de Minecraft
                running = check_minecraft_processes()
                result = {
                    'running': running,
                    'method': 'search'
                }
        
        # Escribir resultado como JSON
        print(json.dumps(result, ensure_ascii=False), flush=True)
        
    except json.JSONDecodeError as e:
        error_result = {
            'running': False,
            'error': f'Error al parsear JSON: {str(e)}',
            'error_type': 'JSONDecodeError'
        }
        print(json.dumps(error_result, ensure_ascii=False), flush=True)
        sys.exit(1)
        
    except Exception as e:
        error_result = {
            'running': False,
            'error': str(e),
            'error_type': type(e).__name__
        }
        print(json.dumps(error_result, ensure_ascii=False), flush=True)
        sys.exit(1)

if __name__ == "__main__":
    main()

