import tkinter as tk
from tkinter import messagebox, ttk
import os
import json
import subprocess
import threading
import requests
import zipfile
import io
from pathlib import Path
import hashlib

# ==================== CONFIGURACIÓN ====================
APP_NAME = "Mi Servidor Minecraft"
APP_VERSION = "1.0.0"
CONFIG_FILE = "launcher_config.json"

# CONFIGURA AQUÍ TU VERSIÓN Y MODS
MINECRAFT_VERSION = "1.20.1"  # Cambia a la versión que necesites
FORGE_VERSION = "47.3.0"  # Versión de Forge para 1.20.1 (REQUERIDO PARA MODS)
MODS_URL = "https://download2281.mediafire.com/0mse57jsu4tgNUbQGnlvmWU1x1ETMUWUWRoHjo22A87v_hoJbz8q5385twe6rCmwpj69p-smcmSfywEk3iraFr8A2pmTKHSIYuB5HVFbmd03oI5As0oXDlLfLn4ifFqSokJ5i3Wcg1rRBuvuPUI7ckBWT0vFp4LjLK0uLEg5afHK/3my6qwx6q4ptrh9/ias.zip"  # URL de tu pack de mods
SERVER_IP = "tu-servidor.com:25565"  # Tu servidor

# Directorios
LAUNCHER_DIR = Path(__file__).parent / "minecraft_custom"
MINECRAFT_DIR = LAUNCHER_DIR / "game"
MODS_DIR = MINECRAFT_DIR / "mods"
VERSIONS_DIR = MINECRAFT_DIR / "versions"
LIBRARIES_DIR = MINECRAFT_DIR / "libraries"
ASSETS_DIR = MINECRAFT_DIR / "assets"
JAVA_DIR = LAUNCHER_DIR / "java"

# APIs de Minecraft
MOJANG_VERSION_MANIFEST = "https://launchermeta.mojang.com/mc/game/version_manifest.json"
MOJANG_ASSETS = "https://resources.download.minecraft.net"

# Java portable
JAVA_VERSION = "17"
if os.name == 'nt':
    JAVA_DOWNLOAD_URLS = [
        "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.12%2B7/OpenJDK17U-jdk_x64_windows_hotspot_17.0.12_7.zip",
        "https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse",
    ]
    JAVA_EXECUTABLE = "javaw.exe"
else:
    JAVA_DOWNLOAD_URLS = [
        "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.12%2B7/OpenJDK17U-jdk_x64_linux_hotspot_17.0.12_7.tar.gz",
        "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse",
    ]
    JAVA_EXECUTABLE = "java"

# Java args
DEFAULT_JAVA_ARGS = ["-Xmx4G", "-Xms2G", "-XX:+UnlockExperimentalVMOptions", 
                     "-XX:+UseG1GC", "-XX:G1NewSizePercent=20",
                     "-XX:G1ReservePercent=20", "-XX:MaxGCPauseMillis=50",
                     "-XX:G1HeapRegionSize=32M"]

# ==================== CLASE PRINCIPAL ====================
class MinecraftLauncherApp:
    def __init__(self, root):
        self.root = root
        self.root.title(APP_NAME)
        self.root.geometry("520x500")
        self.root.resizable(False, False)
        
        # Crear directorios
        for directory in [LAUNCHER_DIR, MINECRAFT_DIR, MODS_DIR, VERSIONS_DIR, 
                         LIBRARIES_DIR, ASSETS_DIR, JAVA_DIR]:
            directory.mkdir(parents=True, exist_ok=True)
        
        self.config = self.load_config()
        self.username = self.config.get('username', '')
        self.mods_installed = self.config.get('mods_installed', False)
        self.java_installed = self.config.get('java_installed', False)
        self.minecraft_installed = self.config.get('minecraft_installed', False)
        
        self.create_widgets()
        self.check_installation()
    
    def load_config(self):
        if os.path.exists(CONFIG_FILE):
            try:
                with open(CONFIG_FILE, 'r') as f:
                    return json.load(f)
            except:
                return {}
        return {}
    
    def save_config(self):
        self.config['username'] = self.username
        self.config['mods_installed'] = self.mods_installed
        self.config['java_installed'] = self.java_installed
        self.config['minecraft_installed'] = self.minecraft_installed
        with open(CONFIG_FILE, 'w') as f:
            json.dump(self.config, f)
    
    def create_widgets(self):
        # Título
        title_label = tk.Label(self.root, text=APP_NAME, 
                              font=("Arial", 20, "bold"), fg="#4CAF50")
        title_label.pack(pady=15)
        
        # Frame principal
        main_frame = tk.Frame(self.root)
        main_frame.pack(pady=10, padx=20, fill="both", expand=True)
        
        # Usuario
        tk.Label(main_frame, text="Nombre de usuario:", font=("Arial", 11)).pack(pady=5)
        self.username_entry = tk.Entry(main_frame, font=("Arial", 11), width=30)
        self.username_entry.insert(0, self.username)
        self.username_entry.pack(pady=5)
        
        # Info
        info_frame = tk.Frame(main_frame)
        info_frame.pack(pady=10)
        
        tk.Label(info_frame, text=f"Versión: {MINECRAFT_VERSION}", 
                font=("Arial", 10), fg="gray").pack()
        tk.Label(info_frame, text=f"Servidor: {SERVER_IP}", 
                font=("Arial", 10), fg="gray").pack()
        tk.Label(info_frame, text="Modo: No Premium (Offline)", 
                font=("Arial", 9), fg="blue").pack()
        
        # Barra de progreso
        self.progress = ttk.Progressbar(main_frame, length=450, mode='indeterminate')
        self.progress.pack(pady=15)
        
        # Labels de estado
        self.status_label = tk.Label(main_frame, text="Inicializando...", 
                                     font=("Arial", 10, "bold"), fg="orange")
        self.status_label.pack(pady=5)
        
        self.progress_detail = tk.Label(main_frame, text="", 
                                       font=("Arial", 8), fg="gray")
        self.progress_detail.pack(pady=2)
        
        # Botón de lanzar
        self.launch_button = tk.Button(main_frame, text="JUGAR", 
                                       font=("Arial", 14, "bold"),
                                       bg="#4CAF50", fg="white",
                                       command=self.start_game,
                                       width=20, height=2,
                                       state="disabled")
        self.launch_button.pack(pady=15)
        
        # Botones adicionales
        buttons_frame = tk.Frame(main_frame)
        buttons_frame.pack(pady=5)
        
        tk.Button(buttons_frame, text="Reinstalar Todo", 
                 command=self.reinstall_all, font=("Arial", 9)).pack(side="left", padx=3)
        tk.Button(buttons_frame, text="Reinstalar Mods", 
                 command=self.reinstall_mods, font=("Arial", 9)).pack(side="left", padx=3)
        tk.Button(buttons_frame, text="Abrir Carpeta", 
                 command=self.open_folder, font=("Arial", 9)).pack(side="left", padx=3)
    
    def check_installation(self):
        threading.Thread(target=self._check_installation_thread, daemon=True).start()
    
    def _check_installation_thread(self):
        try:
            # 1. Verificar/Instalar Java
            java_path = self.find_java()
            if not java_path:
                self.install_java()
                java_path = self.find_java()
            else:
                self.java_installed = True
                self.save_config()
            
            # 2. Verificar/Descargar Minecraft
            if not self.minecraft_installed or not self.verify_minecraft_files():
                self.download_minecraft()
            
            # 3. Verificar/Descargar Mods
            if not self.mods_installed:
                self.download_mods()
            
            # Todo listo
            if java_path and self.minecraft_installed and self.mods_installed:
                self.update_status("¡Listo para jugar!", "green")
                self.progress_detail.config(text="Todo instalado correctamente")
                self.launch_button.config(state="normal")
            else:
                self.update_status("Error en instalación", "red")
                
        except Exception as e:
            self.update_status(f"Error: {str(e)[:50]}", "red")
            self.progress_detail.config(text="")
    
    def verify_minecraft_files(self):
        """Verifica que Forge esté correctamente instalado"""
        version_dir = VERSIONS_DIR / f"{MINECRAFT_VERSION}-forge-{FORGE_VERSION}"
        jar_file = version_dir / f"forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.jar"
        json_file = version_dir / f"forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.json"
        return jar_file.exists() and json_file.exists()

    
    def download_minecraft(self):
        """Descargar Forge"""
        try:
        self.progress.start()
        self.update_status("Descargando Forge...", "blue")
        self.update_progress_detail("Obteniendo archivos...")

        version_dir = VERSIONS_DIR / f"{MINECRAFT_VERSION}-forge-{FORGE_VERSION}"
        version_dir.mkdir(parents=True, exist_ok=True)

        forge_base = f"https://maven.minecraftforge.net/net/minecraftforge/forge/{MINECRAFT_VERSION}-{FORGE_VERSION}"

        # Descargar JSON
        forge_json_url = f"{forge_base}/forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.json"
        response = requests.get(forge_json_url, timeout=30)
        response.raise_for_status()
        version_data = response.json()

        json_path = version_dir / f"forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.json"
        with open(json_path, "w") as f:
            json.dump(version_data, f)

        # Descargar Forge JAR
        forge_jar_url = f"{forge_base}/forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.jar"
        self.update_progress_detail("Descargando Forge JAR...")
        response = requests.get(forge_jar_url, stream=True, timeout=60)
        response.raise_for_status()

        jar_path = version_dir / f"forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.jar"
        with open(jar_path, "wb") as f:
            f.write(response.content)

        # Descargar librerías Forge
        self.update_progress_detail("Descargando librerías...")
        self.download_libraries(version_data)

        self.minecraft_installed = True
        self.save_config()
        self.update_status("Forge instalado", "green")

    except Exception as e:
        self.update_status("Error al instalar Forge", "red")
        messagebox.showerror("Error", f"No se pudo instalar Forge:\n{e}")
    finally:
        self.progress.stop()

    
    def download_libraries(self, version_data):
        """Descarga las librerías necesarias"""
        libraries = version_data.get('libraries', [])
        total = len(libraries)
        
        for idx, lib in enumerate(libraries):
            try:
                # Verificar reglas (OS específico)
                if 'rules' in lib:
                    allowed = False
                    for rule in lib['rules']:
                        if rule['action'] == 'allow':
                            if 'os' not in rule:
                                allowed = True
                            elif rule['os']['name'] == ('windows' if os.name == 'nt' else 'linux'):
                                allowed = True
                    if not allowed:
                        continue
                
                if 'downloads' not in lib or 'artifact' not in lib['downloads']:
                    continue
                
                artifact = lib['downloads']['artifact']
                lib_path = LIBRARIES_DIR / artifact['path']
                
                # Skip si ya existe
                if lib_path.exists():
                    continue
                
                lib_path.parent.mkdir(parents=True, exist_ok=True)
                
                self.update_progress_detail(f"Librería {idx + 1}/{total}: {lib_path.name[:40]}")
                
                response = requests.get(artifact['url'], timeout=30)
                response.raise_for_status()
                
                with open(lib_path, 'wb') as f:
                    f.write(response.content)
                    
            except Exception as e:
                print(f"Error descargando librería: {e}")
                continue
    
    def download_assets(self, version_data):
        """Descarga los assets (recursos del juego)"""
        try:
            asset_index = version_data['assetIndex']
            asset_index_file = ASSETS_DIR / 'indexes' / f"{asset_index['id']}.json"
            asset_index_file.parent.mkdir(parents=True, exist_ok=True)
            
            # Descargar índice de assets
            response = requests.get(asset_index['url'], timeout=30)
            response.raise_for_status()
            
            with open(asset_index_file, 'w') as f:
                f.write(response.text)
            
            assets_data = response.json()
            objects = assets_data.get('objects', {})
            
            # Descargar solo assets esenciales (primeros 100)
            essential_assets = list(objects.items())[:100]
            
            for idx, (name, obj) in enumerate(essential_assets):
                try:
                    hash_code = obj['hash']
                    hash_prefix = hash_code[:2]
                    
                    asset_path = ASSETS_DIR / 'objects' / hash_prefix / hash_code
                    
                    if asset_path.exists():
                        continue
                    
                    asset_path.parent.mkdir(parents=True, exist_ok=True)
                    
                    url = f"{MOJANG_ASSETS}/{hash_prefix}/{hash_code}"
                    response = requests.get(url, timeout=20)
                    response.raise_for_status()
                    
                    with open(asset_path, 'wb') as f:
                        f.write(response.content)
                        
                except:
                    continue
                    
        except Exception as e:
            print(f"Error descargando assets: {e}")
    
    def download_mods(self):
        """Descarga e instala los mods"""
        try:
            self.progress.start()
            self.update_status("Descargando mods...", "blue")
            self.update_progress_detail("Conectando al servidor...")
            
            MODS_DIR.mkdir(parents=True, exist_ok=True)
            
            for mod_file in MODS_DIR.glob("*.jar"):
                mod_file.unlink()
            
            self.update_progress_detail("Descargando pack de mods...")
            
            headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
            response = requests.get(MODS_URL, headers=headers, timeout=60, allow_redirects=True)
            response.raise_for_status()
            
            if not response.content.startswith(b'PK'):
                raise Exception("El archivo no es un ZIP válido")
            
            self.update_progress_detail("Instalando mods...")
            
            with zipfile.ZipFile(io.BytesIO(response.content)) as z:
                z.extractall(MODS_DIR)
            
            self.mods_installed = True
            self.save_config()
            
            self.update_status("Mods instalados", "green")
            self.update_progress_detail("")
            
        except Exception as e:
            self.update_status("Error con mods", "red")
            self.update_progress_detail("")
            messagebox.showerror("Error", f"Error al descargar mods:\n{e}")
        finally:
            self.progress.stop()
    
    def install_java(self):
        """Instala Java portable"""
        try:
            self.progress.start()
            self.update_status("Instalando Java...", "blue")
            self.update_progress_detail("Descargando Java 17...")
            
            java_zip = None
            for idx, url in enumerate(JAVA_DOWNLOAD_URLS):
                try:
                    self.update_progress_detail(f"Fuente {idx + 1}/{len(JAVA_DOWNLOAD_URLS)}...")
                    
                    headers = {'User-Agent': 'Mozilla/5.0'}
                    response = requests.get(url, stream=True, headers=headers, timeout=30)
                    response.raise_for_status()
                    
                    total_size = int(response.headers.get('content-length', 0))
                    downloaded = 0
                    java_zip = io.BytesIO()
                    
                    for chunk in response.iter_content(chunk_size=8192):
                        if chunk:
                            java_zip.write(chunk)
                            downloaded += len(chunk)
                            if total_size > 0:
                                percent = (downloaded / total_size) * 100
                                self.update_progress_detail(f"Descargando: {percent:.1f}%")
                    
                    java_zip.seek(0)
                    break
                except:
                    continue
            
            if not java_zip:
                raise Exception("No se pudo descargar Java")
            
            self.update_progress_detail("Extrayendo Java...")
            
            try:
                with zipfile.ZipFile(java_zip) as z:
                    z.extractall(JAVA_DIR)
            except:
                java_zip.seek(0)
                import tarfile
                with tarfile.open(fileobj=java_zip, mode='r:gz') as tar:
                    tar.extractall(JAVA_DIR)
            
            self.java_installed = True
            self.save_config()
            
            self.update_status("Java instalado", "green")
            self.update_progress_detail("")
            
        except Exception as e:
            self.update_status("Error con Java", "red")
            self.update_progress_detail("")
            messagebox.showerror("Error", f"Error instalando Java:\n{e}")
        finally:
            self.progress.stop()
    
    def find_java(self):
        """Encuentra Java"""
        # Java portable
        try:
            for item in JAVA_DIR.iterdir():
                if item.is_dir() and 'jdk' in item.name.lower():
                    for java_file in item.rglob(JAVA_EXECUTABLE):
                        if 'bin' in str(java_file):
                            return str(java_file)
        except:
            pass
        
        # Java en PATH
        try:
            result = subprocess.run(['java', '-version'], 
                                  capture_output=True, timeout=3)
            if result.returncode == 0:
                return 'java'
        except:
            pass
        
        return None
    
    def start_game(self):
        username = self.username_entry.get().strip()
        
        if not username:
            messagebox.showwarning("Advertencia", "Ingresa un nombre de usuario")
            return
        
        self.username = username
        self.save_config()
        
        threading.Thread(target=self.launch_minecraft, daemon=True).start()
    
    def launch_minecraft(self):
        """Lanza Minecraft"""
        try:
            self.launch_button.config(state="disabled")
            self.progress.start()
            self.update_status("Iniciando Minecraft...", "blue")
            
            java_path = self.find_java()
            if not java_path:
                raise Exception("No se encontró Java")
            
            # Cargar JSON de versión
            json_file = VERSIONS_DIR / f"{MINECRAFT_VERSION}-forge-{FORGE_VERSION}" / f"forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.json"

            with open(json_file, 'r') as f:
                version_data = json.load(f)
            
            # Construir classpath
            libraries = []
            for lib in version_data.get('libraries', []):
                if 'downloads' in lib and 'artifact' in lib['downloads']:
                    lib_path = LIBRARIES_DIR / lib['downloads']['artifact']['path']
                    if lib_path.exists():
                        libraries.append(str(lib_path))
            
            # Agregar JAR del cliente
            client_jar = (VERSIONS_DIR / f"{MINECRAFT_VERSION}-forge-{FORGE_VERSION}" / f"forge-{MINECRAFT_VERSION}-{FORGE_VERSION}.jar")

            libraries.append(str(client_jar))
            
            classpath = os.pathsep.join(libraries)
            
            # Comando de lanzamiento
            # Comando de lanzamiento Forge
            cmd = [str(java_path)] + DEFAULT_JAVA_ARGS + [
                "-cp", classpath,
                "cpw.mods.bootstraplauncher.BootstrapLauncher",
                "--username", self.username,
                "--version", f"{MINECRAFT_VERSION}-forge-{FORGE_VERSION}",
                "--gameDir", str(MINECRAFT_DIR),
                "--assetsDir", str(ASSETS_DIR),
                "--assetIndex", version_data['assetIndex']['id'],
                "--uuid", "00000000-0000-0000-0000-000000000000",
                "--accessToken", "null",
                "--userType", "legacy",

                # Argumentos especiales de Forge:
                "--launchTarget", "forgeclient",
                "--fml.forgeVersion", FORGE_VERSION,
                "--fml.mcVersion", MINECRAFT_VERSION,
                "--fml.forgeGroup", "net.minecraftforge"
            ]

            
            subprocess.Popen(cmd, cwd=str(MINECRAFT_DIR))
            
            self.update_status("¡Minecraft iniciado!", "green")
            
        except Exception as e:
            self.update_status("Error al iniciar", "red")
            messagebox.showerror("Error", f"No se pudo iniciar:\n{e}")
        finally:
            self.progress.stop()
            self.launch_button.config(state="normal")
    
    def update_status(self, msg, color="black"):
        self.status_label.config(text=msg, fg=color)
    
    def update_progress_detail(self, msg):
        self.progress_detail.config(text=msg)
    
    def reinstall_mods(self):
        self.mods_installed = False
        threading.Thread(target=self.download_mods, daemon=True).start()
    
    def reinstall_all(self):
        self.minecraft_installed = False
        self.mods_installed = False
        self.java_installed = False
        self.launch_button.config(state="disabled")
        self.check_installation()
    
    def open_folder(self):
        if os.name == 'nt':
            os.startfile(MINECRAFT_DIR)
        else:
            subprocess.run(['xdg-open', str(MINECRAFT_DIR)])

def main():
    root = tk.Tk()
    app = MinecraftLauncherApp(root)
    root.mainloop()

if __name__ == "__main__":
    main()