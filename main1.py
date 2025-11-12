import minecraft_launcher_lib
import subprocess
import os
import tkinter as tk
from tkinter import ttk, messagebox, scrolledtext, filedialog
import threading
import zipfile
import json
from datetime import datetime, timedelta
import shutil
import glob
import time
import tempfile
import requests
import psutil

# Usar el directorio actual del proyecto o el directorio de usuario
minecraft_directorio = os.path.join(os.path.dirname(os.path.abspath(__file__)), "minecraft_launcher")
config_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "launcher_config.json")


class MinecraftLauncherGUI:
    def __init__(self, root):
        self.root = root
        self.root.title("Minecraft Launcher")
        
        # Configurar tamaño de ventana
        window_width = 720
        window_height = 500
        
        # Obtener dimensiones de la pantalla
        screen_width = self.root.winfo_screenwidth()
        screen_height = self.root.winfo_screenheight()
        
        # Calcular posición para centrar la ventana
        x = (screen_width - window_width) // 2
        y = (screen_height - window_height) // 2
        
        # Establecer tamaño y posición
        self.root.geometry(f"{window_width}x{window_height}+{x}+{y}")
        self.root.resizable(False, False)
        
        # Cargar configuraciones guardadas PRIMERO
        self.config = self.cargar_configuracion()
        
        # Cargar tema desde configuración
        self.tema_actual = self.config.get('theme', 'dark')
        self.aplicar_tema(self.tema_actual)
        
        self.root.configure(bg=self.color_fondo)
        
        self.version_fija = "1.20.1-forge"  # Versión fija
        self.username = ""
        self.game_process = None  # Proceso de Minecraft
        self.playtime_tracker = None  # Thread para tracking de tiempo
        
        # Inicializar perfiles si no existen
        if 'profiles' not in self.config:
            self.config['profiles'] = {'default': {'username': self.config.get('username', 'Player')}}
        if 'current_profile' not in self.config:
            self.config['current_profile'] = 'default'
        if 'servers' not in self.config:
            self.config['servers'] = []
        
        self.crear_interfaz()
        self.aplicar_configuracion()
        self.verificar_version_instalada()
        
        # Iniciar tracking de tiempo de juego
        self.iniciar_tracking_tiempo()
        
        # Configurar atajos de teclado
        self.configurar_atajos()
        
        # Verificar auto-backup
        if self.config.get('auto_backup_enabled', False):
            threading.Thread(target=self.verificar_auto_backup, daemon=True).start()
    
    def crear_interfaz(self):
        # Container principal
        self.container = tk.Frame(self.root, bg=self.color_fondo)
        self.container.pack(fill="both", expand=True)
        
        # Espaciadores para centrar verticalmente
        self.spacer_top = tk.Frame(self.container, bg=self.color_fondo, height=1)
        self.spacer_top.pack(fill="x", expand=False)
        
        # Frame central con contenido - centrado horizontalmente
        self.center_frame = tk.Frame(self.container, bg=self.color_fondo)
        self.center_frame.pack(fill="x")
        self.center_frame.grid_columnconfigure(0, weight=1)
        self.center_frame.grid_columnconfigure(2, weight=1)
        
        # Frame interno con ancho fijo - centrado
        self.inner_frame = tk.Frame(self.center_frame, bg=self.color_fondo, width=420)
        self.inner_frame.grid(row=0, column=1, pady=20)
        self.inner_frame.grid_columnconfigure(0, weight=1)
        
        # Configurar estilo de la barra de progreso
        style = ttk.Style()
        style.theme_use('clam')
        style.configure("TProgressbar",
                       background=self.color_verde,
                       troughcolor=self.color_entrada,
                       borderwidth=0,
                       lightcolor=self.color_verde,
                       darkcolor=self.color_verde,
                       thickness=3)
        
        # Título minimalista
        self.title_label = tk.Label(
            self.inner_frame,
            text="MI POLLA CON CEBOLLA",
            font=("Segoe UI", 40, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        self.title_label.grid(row=0, column=0, pady=(0, 60), sticky="ew")
        
        # Versión - más discreta
        self.version_label = tk.Label(
            self.inner_frame,
            text="1.20.1 Forge",
            font=("Segoe UI", 11),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        )
        self.version_label.grid(row=1, column=0, pady=(0, 40), sticky="ew")
        
        # Campo de usuario - minimalista
        self.username_entry = tk.Entry(
            self.inner_frame,
            font=("Segoe UI", 13),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            relief="flat",
            borderwidth=0,
            justify="center"
        )
        self.username_entry.grid(row=2, column=0, pady=(0, 20), ipady=12, ipadx=20, sticky="ew")
        # El username se carga desde la configuración en aplicar_configuracion()
        self.username_entry.config(highlightthickness=2, highlightbackground=self.color_borde, highlightcolor=self.color_verde)
        # Guardar username cuando cambie
        self.username_entry.bind('<KeyRelease>', lambda e: self.guardar_configuracion())
        self.username_entry.bind('<FocusOut>', lambda e: self.guardar_configuracion())
        
        # Mostrar RAM actual (solo lectura, el control está en avanzado)
        self.ram_display_frame = tk.Frame(self.inner_frame, bg=self.color_fondo)
        self.ram_display_frame.grid(row=3, column=0, pady=(0, 30), sticky="ew")
        
        self.ram_label = tk.Label(
            self.ram_display_frame,
            text="RAM configurada:",
            font=("Segoe UI", 9),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        )
        self.ram_label.pack(side="left")
        
        self.ram_value_label = tk.Label(
            self.ram_display_frame,
            text="2GB",
            font=("Segoe UI", 9),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        self.ram_value_label.pack(side="left", padx=(5, 0))
        
        # Label pequeño indicando que se cambia en avanzado
        self.hint_label = tk.Label(
            self.ram_display_frame,
            text="(configurar en ⚙️ Avanzado)",
            font=("Segoe UI", 7),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        )
        self.hint_label.pack(side="left", padx=(10, 0))
        
        # Botón de jugar - destacado y minimalista
        self.play_button = tk.Button(
            self.inner_frame,
            text="JUGAR",
            font=("Segoe UI", 16, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            activeforeground="white",
            relief="flat",
            borderwidth=0,
            cursor="hand2",
            command=self.jugar,
            padx=60,
            pady=16,
            state="normal"
        )
        self.play_button.grid(row=4, column=0, pady=(0, 20), sticky="ew")
        
        # Barra de progreso minimalista (solo se muestra cuando está activa)
        self.progress = ttk.Progressbar(
            self.inner_frame,
            mode='indeterminate',
            style="TProgressbar"
        )
        
        # Estado - discreto
        self.status_label = tk.Label(
            self.inner_frame,
            text="Listo",
            font=("Segoe UI", 9),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        )
        self.status_label.grid(row=6, column=0, pady=(10, 0), sticky="ew")
        
        # Botón de ajustes
        settings_frame = tk.Frame(self.inner_frame, bg=self.color_fondo)
        settings_frame.grid(row=7, column=0, pady=(10, 0), sticky="ew")
        
        self.settings_button = tk.Button(
            settings_frame,
            text="⚙️ Ajustes",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            activeforeground=self.color_texto,
            relief="flat",
            borderwidth=0,
            cursor="hand2",
            command=self.mostrar_ajustes,
            padx=20,
            pady=10
        )
        self.settings_button.pack()
        
        # Espaciador inferior
        self.spacer_bottom = tk.Frame(self.container, bg=self.color_fondo, height=1)
        self.spacer_bottom.pack(fill="x", expand=True)
        
        # Guardar referencias a todos los frames para actualización de temas
        self.all_frames = [
            self.container, self.spacer_top, self.center_frame, self.inner_frame,
            self.ram_display_frame, settings_frame, self.spacer_bottom
        ]
        
        # Verificar Java al inicio
        threading.Thread(target=self.verificar_java, daemon=True).start()
    
    def actualizar_ram_label(self, value=None):
        """Actualiza el label que muestra la cantidad de RAM seleccionada"""
        if value is None:
            # Obtener del config si no se pasa valor
            ram_value = self.config.get('ram', 2.0)
        else:
            ram_value = float(value)
        
        if ram_value.is_integer():
            self.ram_value_label.config(text=f"{int(ram_value)}GB")
        else:
            self.ram_value_label.config(text=f"{ram_value}GB")
    
    def cargar_configuracion(self):
        """Carga la configuración desde el archivo JSON"""
        try:
            if os.path.exists(config_file):
                with open(config_file, 'r', encoding='utf-8') as f:
                    config = json.load(f)
                    return config
        except Exception as e:
            print(f"Error al cargar configuración: {e}")
        
        # Configuración por defecto
        return {
            'username': 'Player',
            'ram': 2.0,
            'resolution': {'width': 854, 'height': 480},
            'fullscreen': False,
            'java_path': '',
            'total_playtime': 0,
            'last_session': None,
            'session_start': None,
            'profiles': {},  # Perfiles de usuario
            'current_profile': 'default',
            'servers': [],  # Servidores favoritos
            'theme': 'dark',  # Tema por defecto
            'game_process': None,  # PID del proceso de juego
            'session_history': [],  # Historial de sesiones
            'auto_backup_enabled': False,  # Auto-backup
            'auto_backup_interval': 7,  # Días entre backups
            'last_backup': None
        }
    
    def guardar_configuracion(self):
        """Guarda la configuración actual en el archivo JSON"""
        try:
            # Mantener configuraciones existentes
            config = self.config.copy()
            config.update({
                'username': self.username_entry.get().strip() or 'Player'
                # RAM se guarda desde la ventana de configuración avanzada
            })
            
            with open(config_file, 'w', encoding='utf-8') as f:
                json.dump(config, f, indent=4, ensure_ascii=False)
            self.config = config
        except Exception as e:
            print(f"Error al guardar configuración: {e}")
    
    def aplicar_configuracion(self):
        """Aplica la configuración cargada a la interfaz"""
        try:
            # Aplicar username
            if 'username' in self.config:
                self.username_entry.delete(0, tk.END)
                self.username_entry.insert(0, self.config['username'])
            
            # Aplicar RAM (actualizar display)
            if 'ram' in self.config:
                self.actualizar_ram_label(self.config['ram'])
        except Exception as e:
            print(f"Error al aplicar configuración: {e}")
    
    def verificar_version_instalada(self):
        """Verifica si la versión 1.20.1 Forge está instalada, si no, la instala automáticamente"""
        try:
            versiones = minecraft_launcher_lib.utils.get_installed_versions(minecraft_directorio)
            version_encontrada = None
            
            # Buscar versión que contenga "1.20.1" y "forge"
            for version in versiones:
                version_id = version['id'].lower()
                if '1.20.1' in version_id and 'forge' in version_id:
                    version_encontrada = version['id']
                    break
            
            if version_encontrada:
                self.version_fija = version_encontrada
                self.version_label.config(text="1.20.1 Forge", fg=self.color_texto_secundario)
                self.actualizar_estado("Listo", self.color_texto_secundario)
                self.play_button.config(state="normal")
            else:
                # Instalar automáticamente
                self.version_label.config(text="Instalando...", fg=self.color_texto_secundario)
                self.actualizar_estado("Instalando versión...", self.color_verde)
                self.play_button.config(state="disabled")
                self.progress.grid(row=5, column=0, pady=(10, 0), sticky="ew")
                self.progress.start()
                thread = threading.Thread(target=self._instalar_version_fija_thread, daemon=True)
                thread.start()
        except Exception as e:
            # Si hay error, intentar instalar
            self.actualizar_estado("Instalando...", "orange")
            self.play_button.config(state="disabled")
            self.progress.grid(row=5, column=0, pady=(10, 0), sticky="ew")
            self.progress.start()
            thread = threading.Thread(target=self._instalar_version_fija_thread, daemon=True)
            thread.start()
    
    def limpiar_archivos_temporales(self):
        """Limpia archivos temporales que puedan estar bloqueados"""
        try:
            temp_dir = tempfile.gettempdir()
            # Buscar carpetas temporales de minecraft-launcher-lib
            for item in os.listdir(temp_dir):
                if 'minecraft-launcher-lib' in item.lower():
                    item_path = os.path.join(temp_dir, item)
                    try:
                        if os.path.isdir(item_path):
                            # Intentar eliminar después de un pequeño retraso
                            time.sleep(0.5)
                            shutil.rmtree(item_path, ignore_errors=True)
                    except Exception:
                        pass
        except Exception:
            pass
    
    def cerrar_procesos_java(self):
        """Cierra procesos de Java que puedan estar bloqueando archivos"""
        try:
            if os.name == 'nt':  # Windows
                # Intentar cerrar procesos java.exe
                subprocess.run(['taskkill', '/F', '/IM', 'java.exe'], 
                            capture_output=True, 
                            timeout=5)
        except Exception:
            pass
    
    def _instalar_version_fija_thread(self):
        """Instala la versión 1.20.1 con Forge en un hilo separado"""
        max_intentos = 3
        intento = 0
        
        while intento < max_intentos:
            try:
                if intento > 0:
                    self.actualizar_estado(f"Reintentando instalación ({intento + 1}/{max_intentos})...", "orange")
                    time.sleep(2)  # Esperar antes de reintentar
                
                # Limpiar archivos temporales bloqueados
                self.actualizar_estado("Limpiando archivos temporales...", self.color_texto_secundario)
                self.limpiar_archivos_temporales()
                time.sleep(1)
                
                # Cerrar procesos Java que puedan estar bloqueando
                self.actualizar_estado("Cerrando procesos bloqueados...", self.color_texto_secundario)
                self.cerrar_procesos_java()
                time.sleep(1)
                
                self.actualizar_estado("Instalando Minecraft...", self.color_verde)
                os.makedirs(minecraft_directorio, exist_ok=True)
                
                # Instalar versión base de Minecraft
                minecraft_launcher_lib.install.install_minecraft_version("1.20.1", minecraft_directorio)
                
                # Intentar instalar Forge con manejo de errores
                self.actualizar_estado("Instalando Forge...", self.color_verde)
                time.sleep(0.5)  # Pequeña pausa antes de instalar Forge
                
                forge = minecraft_launcher_lib.forge.find_forge_version("1.20.1")
                
                # Intentar instalar Forge con reintentos
                for forge_intento in range(3):
                    try:
                        forge_version_id = minecraft_launcher_lib.forge.install_forge_version(forge, minecraft_directorio)
                        self.version_fija = forge_version_id
                        break
                    except Exception as forge_error:
                        if "WinError 32" in str(forge_error) or "being used by another process" in str(forge_error).lower():
                            if forge_intento < 2:
                                self.actualizar_estado(f"Esperando por archivo bloqueado... ({forge_intento + 1}/3)", "orange")
                                time.sleep(3)
                                self.limpiar_archivos_temporales()
                                continue
                        raise
                
                # Éxito
                self.actualizar_estado("Listo", self.color_texto_secundario)
                self.root.after(0, lambda: self.version_label.config(text="1.20.1 Forge", fg=self.color_texto_secundario))
                self.root.after(0, lambda: self.play_button.config(state="normal"))
                self.root.after(0, lambda: self.progress.grid_remove())
                return  # Salir del bucle si tuvo éxito
                
            except Exception as e:
                intento += 1
                error_msg = str(e)
                
                # Si es error de archivo bloqueado y quedan intentos, reintentar
                if ("WinError 32" in error_msg or "being used by another process" in error_msg.lower()) and intento < max_intentos:
                    continue
                
                # Si no quedan intentos o es otro error, mostrar mensaje
                if intento >= max_intentos:
                    self.actualizar_estado("Error", "red")
                    mensaje_error = f"Error al instalar la versión después de {max_intentos} intentos:\n{error_msg}\n\nSugerencias:\n- Cierra Minecraft si está abierto\n- Cierra otros launchers\n- Reinicia el launcher"
                    self.root.after(0, lambda: messagebox.showerror("Error de Instalación", mensaje_error))
                    self.root.after(0, lambda: self.version_label.config(text="Error", fg="red"))
                else:
                    # Si es otro tipo de error en el primer intento, mostrar inmediatamente
                    self.actualizar_estado("Error", "red")
                    self.root.after(0, lambda: messagebox.showerror("Error", f"Error al instalar la versión:\n{error_msg}"))
                    self.root.after(0, lambda: self.version_label.config(text="Error", fg="red"))
                    break
            finally:
                if intento >= max_intentos:
                    self.progress.stop()
        
        # Si llegamos aquí sin éxito, detener el progreso
        self.progress.stop()
    
    def actualizar_estado(self, mensaje, color=None):
        self.status_label.config(text=mensaje)
        if color:
            self.status_label.config(fg=color)
        self.root.update()
    
    def mostrar_progreso(self, mostrar=True):
        """Muestra u oculta la barra de progreso"""
        if mostrar:
            self.progress.grid(row=5, column=0, pady=(10, 0), sticky="ew")
            self.progress.start()
        else:
            self.progress.stop()
            self.progress.grid_remove()
    
    def seleccionar_zip_local(self):
        """Permite al usuario seleccionar un archivo ZIP local para instalar mods"""
        try:
            archivo = filedialog.askopenfilename(
                title="Seleccionar archivo ZIP de mods",
                filetypes=[("Archivos ZIP", "*.zip"), ("Todos los archivos", "*.*")]
            )
            
            if not archivo:
                return
            
            self.mostrar_progreso(True)
            self.actualizar_estado("Instalando mods...", self.color_verde)
            
            # Crear directorio de mods
            mods_dir = os.path.join(minecraft_directorio, "mods")
            os.makedirs(mods_dir, exist_ok=True)
            
            # Extraer el ZIP
            with zipfile.ZipFile(archivo, 'r') as zip_ref:
                zip_ref.extractall(mods_dir)
            
            # Contar mods extraídos
            mods_extraidos = len([f for f in os.listdir(mods_dir) if f.endswith('.jar')])
            
            if mods_extraidos > 0:
                self.actualizar_estado(f"Mods instalados: {mods_extraidos} mods", self.color_verde)
            else:
                self.actualizar_estado("Advertencia: No se encontraron mods en el ZIP", "orange")
                messagebox.showwarning("Advertencia", "No se encontraron archivos .jar en el ZIP seleccionado.")
            
        except Exception as e:
            error_msg = str(e)
            self.actualizar_estado("Error", "red")
            messagebox.showerror("Error", f"Error al instalar mods desde el archivo:\n{error_msg}")
        finally:
            self.mostrar_progreso(False)
    
    
    def jugar(self):
        username = self.username_entry.get().strip()
        if not username:
            messagebox.showwarning("Advertencia", "Ingresa un nombre de usuario")
            return
        
        if not self.version_fija:
            messagebox.showwarning("Advertencia", "La versión aún se está instalando. Por favor espera.")
            return
        
        self.play_button.config(state="disabled")
        self.mostrar_progreso(True)
        self.actualizar_estado("Iniciando...", self.color_verde)
        
        thread = threading.Thread(target=self._jugar_thread, args=(username, self.version_fija), daemon=True)
        thread.start()
    
    def _jugar_thread(self, nombre, version):
        try:
            # Obtener la RAM seleccionada desde la configuración
            ram_seleccionada = self.config.get('ram', 2.0)
            # Java solo acepta valores enteros para -Xmx y -Xms, así que redondeamos
            ram_value = float(ram_seleccionada)
            ram_max_gb = int(round(ram_value))  # Redondear a entero más cercano
            ram_min_gb = max(1, int(round(ram_value / 2)))  # La mitad, mínimo 1GB
            
            ram_max = f"-Xmx{ram_max_gb}G"
            ram_min = f"-Xms{ram_min_gb}G"
            
            # Obtener configuración de resolución y fullscreen
            res_config = self.config.get('resolution', {'width': 854, 'height': 480})
            fullscreen = self.config.get('fullscreen', False)
            
            # Preparar argumentos del juego
            game_args = []
            if fullscreen:
                game_args.append('--fullscreen')
            else:
                game_args.extend([
                    '--width', str(res_config.get('width', 854)),
                    '--height', str(res_config.get('height', 480))
                ])
            
            options = {
                'username': nombre,
                'uuid': '',
                'token': '',
                'jvArguments': [ram_min, ram_max],
                'launcherVersion': "1.0",
                'customResolution': not fullscreen
            }
            
            # Solo agregar resolución si no está en modo fullscreen
            if not fullscreen:
                options['resolutionWidth'] = str(res_config.get('width', 854))
                options['resolutionHeight'] = str(res_config.get('height', 480))
            
            # Registrar inicio de sesión
            self.config['last_session'] = datetime.now().isoformat()
            self.config['session_start'] = datetime.now().isoformat()
            with open(config_file, 'w', encoding='utf-8') as f:
                json.dump(self.config, f, indent=4, ensure_ascii=False)
            
            minecraft_comando = minecraft_launcher_lib.command.get_minecraft_command(
                version, minecraft_directorio, options
            )
            
            # Asegurar que los argumentos de RAM estén presentes y sean los correctos
            # Buscar y reemplazar cualquier -Xmx existente en el comando
            comando_final = []
            xmx_encontrado = False
            xms_encontrado = False
            
            for arg in minecraft_comando:
                if arg.startswith("-Xmx"):
                    # Reemplazar cualquier -Xmx existente con nuestro valor
                    comando_final.append(ram_max)
                    xmx_encontrado = True
                elif arg.startswith("-Xms"):
                    # Reemplazar cualquier -Xms existente con nuestro valor
                    comando_final.append(ram_min)
                    xms_encontrado = True
                else:
                    comando_final.append(arg)
            
            # Si no se encontraron, agregarlos al inicio (después del comando java)
            if not xmx_encontrado or not xms_encontrado:
                # Encontrar la posición del ejecutable java y agregar los argumentos después
                for i, arg in enumerate(comando_final):
                    if "java" in arg.lower() and i + 1 < len(comando_final):
                        # Insertar después del ejecutable java
                        if not xms_encontrado:
                            comando_final.insert(i + 1, ram_min)
                            xms_encontrado = True
                        if not xmx_encontrado:
                            idx = i + 2 if xms_encontrado else i + 1
                            comando_final.insert(idx, ram_max)
                            xmx_encontrado = True
                        break
            
            # Debug: mostrar el comando para verificar
            print(f"RAM configurada: {ram_max}, {ram_min}")
            print(f"Comando final: {' '.join(comando_final[:10])}...")  # Mostrar primeros 10 elementos
            
            self.actualizar_estado("Listo", self.color_texto_secundario)
            
            # Añadir argumentos de resolución si es necesario
            if not fullscreen and '--width' not in str(comando_final):
                # Insertar argumentos de resolución después de los argumentos de Java
                java_idx = -1
                for i, arg in enumerate(comando_final):
                    if 'java' in arg.lower() and i + 1 < len(comando_final):
                        java_idx = i
                        break
                
                if java_idx >= 0:
                    # Buscar donde insertar (después de los argumentos de JVM)
                    insert_idx = java_idx + 1
                    while insert_idx < len(comando_final) and (
                        comando_final[insert_idx].startswith('-X') or
                        comando_final[insert_idx].startswith('-D') or
                        comando_final[insert_idx] in ['-cp', '-classpath']
                    ):
                        insert_idx += 1
                    
                    comando_final.insert(insert_idx, '--width')
                    comando_final.insert(insert_idx + 1, str(res_config.get('width', 854)))
                    comando_final.insert(insert_idx + 2, '--height')
                    comando_final.insert(insert_idx + 3, str(res_config.get('height', 480)))
            
            proceso = subprocess.Popen(comando_final)
            self.game_process = proceso.pid
            self.config['game_process'] = proceso.pid
            self.config['session_start'] = datetime.now().isoformat()
            self.guardar_configuracion()
            
            # Iniciar tracking de tiempo de juego
            self.iniciar_tracking_tiempo()
            
        except Exception as e:
            error_msg = str(e)
            self.actualizar_estado("Error", "red")
            messagebox.showerror("Error", f"Error al iniciar Minecraft:\n{error_msg}")
        finally:
            self.mostrar_progreso(False)
            self.play_button.config(state="normal")
    
    def verificar_java(self):
        """Verifica si Java está instalado en el sistema"""
        try:
            result = subprocess.run(['java', '-version'], 
                                  capture_output=True, 
                                  timeout=3,
                                  text=True)
            if result.returncode == 0:
                version_info = result.stderr.split('\n')[0]
                self.root.after(0, lambda: self.actualizar_estado(f"Java detectado: {version_info[:30]}...", self.color_texto_secundario))
            else:
                self.root.after(0, lambda: self.actualizar_estado("Java no detectado - usando por defecto", self.color_texto_secundario))
        except Exception as e:
            self.root.after(0, lambda: self.actualizar_estado("Java no encontrado", self.color_texto_secundario))
    
    def gestionar_mods(self):
        """Muestra una ventana para gestionar los mods instalados"""
        mods_dir = os.path.join(minecraft_directorio, "mods")
        
        if not os.path.exists(mods_dir):
            return
        
        mods = [f for f in os.listdir(mods_dir) if f.endswith('.jar')]
        
        if not mods:
            return
        
        # Crear ventana de gestión de mods
        mods_window = tk.Toplevel(self.root)
        mods_window.title("Gestión de Mods")
        mods_window.geometry("600x500")
        mods_window.configure(bg=self.color_fondo)
        mods_window.transient(self.root)
        mods_window.grab_set()
        
        # Título
        title = tk.Label(
            mods_window,
            text=f"Mods Instalados ({len(mods)})",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=10)
        
        # Frame con scrollbar
        frame_container = tk.Frame(mods_window, bg=self.color_fondo)
        frame_container.pack(fill="both", expand=True, padx=20, pady=10)
        
        scrollbar = tk.Scrollbar(frame_container, bg=self.color_entrada, troughcolor=self.color_borde)
        scrollbar.pack(side="right", fill="y")
        
        listbox = tk.Listbox(
            frame_container,
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            selectbackground=self.color_verde,
            selectforeground="white",
            borderwidth=0,
            highlightthickness=0,
            yscrollcommand=scrollbar.set
        )
        listbox.pack(side="left", fill="both", expand=True)
        scrollbar.config(command=listbox.yview)
        
        # Añadir mods a la lista
        for mod in sorted(mods):
            listbox.insert(tk.END, mod)
        
        # Frame de botones
        buttons_frame = tk.Frame(mods_window, bg=self.color_fondo)
        buttons_frame.pack(pady=10)
        
        def eliminar_mod():
            seleccion = listbox.curselection()
            if not seleccion:
                messagebox.showwarning("Advertencia", "Selecciona un mod para eliminar")
                return
            
            mod_seleccionado = listbox.get(seleccion[0])
            respuesta = messagebox.askyesno(
                "Confirmar",
                f"¿Estás seguro de eliminar '{mod_seleccionado}'?"
            )
            
            if respuesta:
                try:
                    mod_path = os.path.join(mods_dir, mod_seleccionado)
                    os.remove(mod_path)
                    listbox.delete(seleccion[0])
                except Exception as e:
                    messagebox.showerror("Error", f"Error al eliminar mod:\n{e}")
        
        def abrir_carpeta():
            try:
                if os.name == 'nt':  # Windows
                    os.startfile(mods_dir)
                elif os.name == 'posix':  # Linux/Mac
                    subprocess.Popen(['xdg-open' if os.name != 'darwin' else 'open', mods_dir])
            except Exception as e:
                messagebox.showerror("Error", f"No se pudo abrir la carpeta:\n{e}")
        
        delete_button = tk.Button(
            buttons_frame,
            text="Eliminar Mod",
            font=("Segoe UI", 10),
            bg="#d32f2f",
            fg="white",
            activebackground="#b71c1c",
            relief="flat",
            cursor="hand2",
            command=eliminar_mod,
            padx=20,
            pady=8
        )
        delete_button.pack(side="left", padx=5)
        
        open_folder_button = tk.Button(
            buttons_frame,
            text="Abrir Carpeta",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=abrir_carpeta,
            padx=20,
            pady=8
        )
        open_folder_button.pack(side="left", padx=5)
        
        close_button = tk.Button(
            buttons_frame,
            text="Cerrar",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=mods_window.destroy,
            padx=20,
            pady=8
        )
        close_button.pack(side="left", padx=5)
    
    def mostrar_configuracion_avanzada(self):
        """Muestra ventana de configuración avanzada"""
        config_window = tk.Toplevel(self.root)
        config_window.title("Configuración Avanzada")
        config_window.geometry("500x500")
        config_window.configure(bg=self.color_fondo)
        config_window.transient(self.root)
        config_window.grab_set()
        
        # Título
        title = tk.Label(
            config_window,
            text="Configuración Avanzada",
            font=("Segoe UI", 16, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=20)
        
        # Frame principal con scroll si es necesario
        canvas = tk.Canvas(config_window, bg=self.color_fondo, highlightthickness=0)
        scrollbar = tk.Scrollbar(config_window, orient="vertical", command=canvas.yview)
        scrollable_frame = tk.Frame(canvas, bg=self.color_fondo)
        
        scrollable_frame.bind(
            "<Configure>",
            lambda e: canvas.configure(scrollregion=canvas.bbox("all"))
        )
        
        canvas.create_window((0, 0), window=scrollable_frame, anchor="nw")
        canvas.configure(yscrollcommand=scrollbar.set)
        
        canvas.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")
        
        main_frame = scrollable_frame
        main_frame.pack(fill="both", expand=True, padx=30, pady=10)
        
        # Control de RAM
        ram_section_label = tk.Label(
            main_frame,
            text="Memoria RAM",
            font=("Segoe UI", 12, "bold"),
            fg=self.color_texto,
            bg=self.color_fondo
        )
        ram_section_label.pack(pady=(0, 10), anchor="w")
        
        ram_frame = tk.Frame(main_frame, bg=self.color_fondo)
        ram_frame.pack(fill="x", pady=5)
        
        tk.Label(
            ram_frame,
            text="RAM asignada:",
            font=("Segoe UI", 10),
            fg=self.color_texto,
            bg=self.color_fondo
        ).pack(side="left", padx=(0, 10))
        
        # Crear scale para RAM en la ventana de configuración
        ram_value_var = tk.DoubleVar(value=self.config.get('ram', 2.0))
        
        # Crear label primero para que pueda ser usado en el callback
        ram_value_label_adv = tk.Label(
            ram_frame,
            text=f"{self.config.get('ram', 2.0)}GB",
            font=("Segoe UI", 10, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo,
            width=6
        )
        
        ram_scale_adv = tk.Scale(
            ram_frame,
            from_=1,
            to=16,
            orient="horizontal",
            bg=self.color_fondo,
            fg=self.color_texto_secundario,
            highlightbackground=self.color_fondo,
            highlightthickness=0,
            troughcolor=self.color_entrada,
            activebackground=self.color_verde,
            sliderrelief="flat",
            length=250,
            resolution=0.5,
            variable=ram_value_var
        )
        
        def actualizar_ram_display_avanzado_wrapper(value):
            self.actualizar_ram_display_avanzado(value, ram_value_label_adv)
        
        ram_scale_adv.config(command=actualizar_ram_display_avanzado_wrapper)
        ram_scale_adv.pack(side="left", fill="x", expand=True)
        ram_value_label_adv.pack(side="left", padx=(10, 0))
        
        # Separador
        separator1 = tk.Frame(main_frame, bg=self.color_borde, height=1)
        separator1.pack(fill="x", pady=20)
        
        # Resolución
        res_section_label = tk.Label(
            main_frame,
            text="Resolución",
            font=("Segoe UI", 12, "bold"),
            fg=self.color_texto,
            bg=self.color_fondo
        )
        res_section_label.pack(pady=(0, 10), anchor="w")
        res_frame = tk.Frame(main_frame, bg=self.color_fondo)
        res_frame.pack(fill="x", pady=10)
        
        tk.Label(
            res_frame,
            text="Resolución:",
            font=("Segoe UI", 10),
            fg=self.color_texto,
            bg=self.color_fondo
        ).pack(side="left", padx=(0, 10))
        
        width_var = tk.StringVar(value=str(self.config.get('resolution', {}).get('width', 854)))
        height_var = tk.StringVar(value=str(self.config.get('resolution', {}).get('height', 480)))
        
        width_entry = tk.Entry(
            res_frame,
            textvariable=width_var,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            width=8,
            relief="flat",
            borderwidth=0,
            insertbackground=self.color_verde
        )
        width_entry.pack(side="left", padx=5)
        
        tk.Label(
            res_frame,
            text="x",
            font=("Segoe UI", 10),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        ).pack(side="left", padx=5)
        
        height_entry = tk.Entry(
            res_frame,
            textvariable=height_var,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            width=8,
            relief="flat",
            borderwidth=0,
            insertbackground=self.color_verde
        )
        height_entry.pack(side="left", padx=5)
        
        # Resoluciones predefinidas
        presets_frame = tk.Frame(main_frame, bg=self.color_fondo)
        presets_frame.pack(fill="x", pady=5)
        
        presets = [
            ("854x480", 854, 480),
            ("1280x720", 1280, 720),
            ("1920x1080", 1920, 1080)
        ]
        
        for text, w, h in presets:
            btn = tk.Button(
                presets_frame,
                text=text,
                font=("Segoe UI", 8),
                bg=self.color_entrada,
                fg=self.color_texto_secundario,
                activebackground=self.color_borde,
                relief="flat",
                cursor="hand2",
                command=lambda w=w, h=h: (width_var.set(str(w)), height_var.set(str(h))),
                padx=10,
                pady=3
            )
            btn.pack(side="left", padx=3)
        
        # Modo pantalla completa
        fullscreen_var = tk.BooleanVar(value=self.config.get('fullscreen', False))
        fullscreen_check = tk.Checkbutton(
            main_frame,
            text="Pantalla completa",
            font=("Segoe UI", 10),
            fg=self.color_texto,
            bg=self.color_fondo,
            selectcolor=self.color_entrada,
            activebackground=self.color_fondo,
            activeforeground=self.color_texto,
            variable=fullscreen_var,
            relief="flat"
        )
        fullscreen_check.pack(pady=15, anchor="w")
        
        # Botones
        buttons_frame = tk.Frame(main_frame, bg=self.color_fondo)
        buttons_frame.pack(pady=20)
        
        def guardar_config():
            try:
                # Guardar RAM
                self.config['ram'] = float(ram_value_var.get())
                
                # Guardar resolución
                self.config['resolution'] = {
                    'width': int(width_var.get()),
                    'height': int(height_var.get())
                }
                self.config['fullscreen'] = fullscreen_var.get()
                
                with open(config_file, 'w', encoding='utf-8') as f:
                    json.dump(self.config, f, indent=4, ensure_ascii=False)
                
                # Actualizar display en la interfaz principal
                self.actualizar_ram_label(self.config['ram'])
                
                config_window.destroy()
            except ValueError:
                messagebox.showerror("Error", "Los valores deben ser números válidos")
            except Exception as e:
                messagebox.showerror("Error", f"Error al guardar:\n{e}")
        
        save_button = tk.Button(
            buttons_frame,
            text="Guardar",
            font=("Segoe UI", 10, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=guardar_config,
            padx=30,
            pady=10
        )
        save_button.pack(side="left", padx=5)
        
        cancel_button = tk.Button(
            buttons_frame,
            text="Cancelar",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=config_window.destroy,
            padx=30,
            pady=10
        )
        cancel_button.pack(side="left", padx=5)
    
    def actualizar_ram_display_avanzado(self, value, label_widget):
        """Actualiza el label de RAM en la ventana avanzada"""
        ram_value = float(value)
        if ram_value.is_integer():
            label_widget.config(text=f"{int(ram_value)}GB")
        else:
            label_widget.config(text=f"{ram_value}GB")
    
    def mostrar_ajustes(self):
        """Muestra el menú principal de ajustes con pestañas organizadas"""
        settings_window = tk.Toplevel(self.root)
        settings_window.title("Ajustes")
        settings_window.geometry("900x700")
        settings_window.configure(bg=self.color_fondo)
        settings_window.transient(self.root)
        settings_window.grab_set()
        
        # Configurar estilo de las pestañas
        style = ttk.Style()
        style.theme_use('clam')
        style.configure("TNotebook",
                       background=self.color_fondo,
                       borderwidth=0)
        style.configure("TNotebook.Tab",
                       background=self.color_entrada,
                       foreground=self.color_texto,
                       padding=[20, 10],
                       font=("Segoe UI", 10))
        style.map("TNotebook.Tab",
                 background=[("selected", self.color_verde)],
                 foreground=[("selected", "white")])
        
        # Crear Notebook (pestañas)
        notebook = ttk.Notebook(settings_window)
        notebook.pack(fill="both", expand=True, padx=10, pady=10)
        
        # PESTAÑA 1: JUEGO
        juego_frame = tk.Frame(notebook, bg=self.color_fondo)
        notebook.add(juego_frame, text="🎮 Juego")
        self._crear_pestaña_juego(juego_frame)
        
        # PESTAÑA 2: MODS
        mods_frame = tk.Frame(notebook, bg=self.color_fondo)
        notebook.add(mods_frame, text="📦 Mods")
        self._crear_pestaña_mods(mods_frame)
        
        # PESTAÑA 3: PERFILES
        perfiles_frame = tk.Frame(notebook, bg=self.color_fondo)
        notebook.add(perfiles_frame, text="👤 Perfiles")
        self._crear_pestaña_perfiles(perfiles_frame)
        
        # PESTAÑA 4: SERVIDORES
        servidores_frame = tk.Frame(notebook, bg=self.color_fondo)
        notebook.add(servidores_frame, text="🌐 Servidores")
        self._crear_pestaña_servidores(servidores_frame)
        
        # PESTAÑA 5: APARIENCIA
        apariencia_frame = tk.Frame(notebook, bg=self.color_fondo)
        notebook.add(apariencia_frame, text="🎨 Apariencia")
        self._crear_pestaña_apariencia(apariencia_frame)
        
        # PESTAÑA 6: BACKUP
        backup_frame = tk.Frame(notebook, bg=self.color_fondo)
        notebook.add(backup_frame, text="💾 Backup")
        self._crear_pestaña_backup(backup_frame)
        
        # PESTAÑA 7: INFORMACIÓN
        info_frame = tk.Frame(notebook, bg=self.color_fondo)
        notebook.add(info_frame, text="ℹ️ Información")
        self._crear_pestaña_informacion(info_frame)
        
        # Botón cerrar
        close_button = tk.Button(
            settings_window,
            text="Cerrar",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=settings_window.destroy,
            padx=30,
            pady=10
        )
        close_button.pack(pady=10)
    
    def _crear_pestaña_juego(self, parent):
        """Crea el contenido de la pestaña Juego"""
        canvas = tk.Canvas(parent, bg=self.color_fondo, highlightthickness=0)
        scrollbar = tk.Scrollbar(parent, orient="vertical", command=canvas.yview)
        scrollable_frame = tk.Frame(canvas, bg=self.color_fondo)
        
        scrollable_frame.bind(
            "<Configure>",
            lambda e: canvas.configure(scrollregion=canvas.bbox("all"))
        )
        
        canvas.create_window((0, 0), window=scrollable_frame, anchor="nw")
        canvas.configure(yscrollcommand=scrollbar.set)
        
        canvas.pack(side="left", fill="both", expand=True, padx=10, pady=10)
        scrollbar.pack(side="right", fill="y")
        
        main_frame = scrollable_frame
        main_frame.pack(fill="both", expand=True, padx=20, pady=10)
        
        # Control de RAM
        ram_section_label = tk.Label(
            main_frame,
            text="Memoria RAM",
            font=("Segoe UI", 12, "bold"),
            fg=self.color_texto,
            bg=self.color_fondo
        )
        ram_section_label.pack(pady=(0, 10), anchor="w")
        
        ram_frame = tk.Frame(main_frame, bg=self.color_fondo)
        ram_frame.pack(fill="x", pady=5)
        
        ram_value_var = tk.StringVar(value=str(self.config.get('ram', 2.0)))
        ram_scale = tk.Scale(
            ram_frame,
            from_=1.0,
            to=16.0,
            resolution=0.5,
            orient="horizontal",
            variable=ram_value_var,
            font=("Segoe UI", 9),
            bg=self.color_fondo,
            fg=self.color_texto,
            highlightthickness=0,
            troughcolor=self.color_entrada,
            activebackground=self.color_verde,
            length=400,
            command=lambda v: self.actualizar_ram_display_avanzado(v, ram_display_label)
        )
        ram_scale.pack(side="left", fill="x", expand=True)
        
        ram_display_label = tk.Label(
            ram_frame,
            text=f"{self.config.get('ram', 2.0)}GB",
            font=("Segoe UI", 10, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo,
            width=8
        )
        ram_display_label.pack(side="left", padx=10)
        
        # Resolución
        res_section_label = tk.Label(
            main_frame,
            text="Resolución",
            font=("Segoe UI", 12, "bold"),
            fg=self.color_texto,
            bg=self.color_fondo
        )
        res_section_label.pack(pady=(20, 10), anchor="w")
        
        res_frame = tk.Frame(main_frame, bg=self.color_fondo)
        res_frame.pack(fill="x", pady=5)
        
        tk.Label(
            res_frame,
            text="Resolución:",
            font=("Segoe UI", 10),
            fg=self.color_texto,
            bg=self.color_fondo
        ).pack(side="left", padx=(0, 10))
        
        width_var = tk.StringVar(value=str(self.config.get('resolution', {}).get('width', 854)))
        height_var = tk.StringVar(value=str(self.config.get('resolution', {}).get('height', 480)))
        
        width_entry = tk.Entry(
            res_frame,
            textvariable=width_var,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            width=8,
            relief="flat",
            borderwidth=0,
            insertbackground=self.color_verde
        )
        width_entry.pack(side="left", padx=5)
        
        tk.Label(
            res_frame,
            text="x",
            font=("Segoe UI", 10),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        ).pack(side="left", padx=5)
        
        height_entry = tk.Entry(
            res_frame,
            textvariable=height_var,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            width=8,
            relief="flat",
            borderwidth=0,
            insertbackground=self.color_verde
        )
        height_entry.pack(side="left", padx=5)
        
        # Resoluciones predefinidas
        presets_frame = tk.Frame(main_frame, bg=self.color_fondo)
        presets_frame.pack(fill="x", pady=5)
        
        presets = [
            ("854x480", 854, 480),
            ("1280x720", 1280, 720),
            ("1920x1080", 1920, 1080)
        ]
        
        for text, w, h in presets:
            btn = tk.Button(
                presets_frame,
                text=text,
                font=("Segoe UI", 8),
                bg=self.color_entrada,
                fg=self.color_texto_secundario,
                activebackground=self.color_borde,
                relief="flat",
                cursor="hand2",
                command=lambda w=w, h=h: (width_var.set(str(w)), height_var.set(str(h))),
                padx=10,
                pady=3
            )
            btn.pack(side="left", padx=3)
        
        # Modo pantalla completa
        fullscreen_var = tk.BooleanVar(value=self.config.get('fullscreen', False))
        fullscreen_check = tk.Checkbutton(
            main_frame,
            text="Pantalla completa",
            font=("Segoe UI", 10),
            fg=self.color_texto,
            bg=self.color_fondo,
            selectcolor=self.color_entrada,
            activebackground=self.color_fondo,
            activeforeground=self.color_texto,
            variable=fullscreen_var,
            relief="flat"
        )
        fullscreen_check.pack(pady=15, anchor="w")
        
        # Botón guardar
        def guardar_config_juego():
            try:
                self.config['ram'] = float(ram_value_var.get())
                self.config['resolution'] = {
                    'width': int(width_var.get()),
                    'height': int(height_var.get())
                }
                self.config['fullscreen'] = fullscreen_var.get()
                
                with open(config_file, 'w', encoding='utf-8') as f:
                    json.dump(self.config, f, indent=4, ensure_ascii=False)
                
                self.actualizar_ram_label(self.config['ram'])
            except ValueError:
                messagebox.showerror("Error", "Los valores deben ser números válidos")
            except Exception as e:
                messagebox.showerror("Error", f"Error al guardar:\n{e}")
        
        save_button = tk.Button(
            main_frame,
            text="Guardar Configuración",
            font=("Segoe UI", 10, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=guardar_config_juego,
            padx=30,
            pady=10
        )
        save_button.pack(pady=20)
    
    def _crear_pestaña_mods(self, parent):
        """Crea el contenido de la pestaña Mods"""
        main_frame = tk.Frame(parent, bg=self.color_fondo)
        main_frame.pack(fill="both", expand=True, padx=20, pady=20)
        
        # Título
        title = tk.Label(
            main_frame,
            text="Gestión de Mods",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=10)
        
        # Botones de acción
        buttons_frame = tk.Frame(main_frame, bg=self.color_fondo)
        buttons_frame.pack(pady=20)
        
        tk.Button(
            buttons_frame,
            text="📁 Instalar desde ZIP",
            font=("Segoe UI", 10),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=self.seleccionar_zip_local,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="🌐 Instalar desde URL",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=self.descargar_mods_url,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="📋 Gestionar Mods",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=self.gestionar_mods,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="✔️ Verificar Integridad",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=self.verificar_integridad_mods,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="🎨 Texture Packs",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=self.gestionar_texture_packs,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
    
    def _crear_pestaña_perfiles(self, parent):
        """Crea el contenido de la pestaña Perfiles"""
        main_frame = tk.Frame(parent, bg=self.color_fondo)
        main_frame.pack(fill="both", expand=True, padx=20, pady=20)
        
        # Botón para gestionar perfiles (abre ventana completa)
        tk.Button(
            main_frame,
            text="👤 Gestionar Perfiles",
            font=("Segoe UI", 12, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=self.gestionar_perfiles,
            padx=30,
            pady=15,
            width=25
        ).pack(pady=50)
    
    def _crear_pestaña_servidores(self, parent):
        """Crea el contenido de la pestaña Servidores"""
        main_frame = tk.Frame(parent, bg=self.color_fondo)
        main_frame.pack(fill="both", expand=True, padx=20, pady=20)
        
        # Botón para gestionar servidores (abre ventana completa)
        tk.Button(
            main_frame,
            text="🌐 Gestionar Servidores",
            font=("Segoe UI", 12, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=self.gestionar_servidores,
            padx=30,
            pady=15,
            width=25
        ).pack(pady=50)
    
    def _crear_pestaña_apariencia(self, parent):
        """Crea el contenido de la pestaña Apariencia"""
        main_frame = tk.Frame(parent, bg=self.color_fondo)
        main_frame.pack(fill="both", expand=True, padx=20, pady=20)
        
        # Botón para gestionar temas (abre ventana completa)
        tk.Button(
            main_frame,
            text="🎨 Gestionar Temas",
            font=("Segoe UI", 12, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=self.gestionar_temas,
            padx=30,
            pady=15,
            width=25
        ).pack(pady=50)
    
    def _crear_pestaña_backup(self, parent):
        """Crea el contenido de la pestaña Backup"""
        main_frame = tk.Frame(parent, bg=self.color_fondo)
        main_frame.pack(fill="both", expand=True, padx=20, pady=20)
        
        # Botón para gestionar backup (abre ventana completa)
        tk.Button(
            main_frame,
            text="💾 Gestionar Backup",
            font=("Segoe UI", 12, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=self.gestionar_backup,
            padx=30,
            pady=15,
            width=25
        ).pack(pady=50)
    
    def _crear_pestaña_informacion(self, parent):
        """Crea el contenido de la pestaña Información"""
        main_frame = tk.Frame(parent, bg=self.color_fondo)
        main_frame.pack(fill="both", expand=True, padx=20, pady=20)
        
        buttons_frame = tk.Frame(main_frame, bg=self.color_fondo)
        buttons_frame.pack(pady=20)
        
        tk.Button(
            buttons_frame,
            text="📊 Estadísticas",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=self.mostrar_estadisticas,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="📋 Logs",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=self.mostrar_logs,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="💻 Información del Sistema",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=self.mostrar_info_sistema,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
    
    def mostrar_logs(self):
        """Muestra una ventana con los logs más recientes"""
        logs_window = tk.Toplevel(self.root)
        logs_window.title("Logs de Minecraft")
        logs_window.geometry("700x500")
        logs_window.configure(bg=self.color_fondo)
        logs_window.transient(self.root)
        
        # Título
        title = tk.Label(
            logs_window,
            text="Logs Recientes",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=10)
        
        # Área de texto con scroll
        text_frame = tk.Frame(logs_window, bg=self.color_fondo)
        text_frame.pack(fill="both", expand=True, padx=20, pady=10)
        
        log_text = scrolledtext.ScrolledText(
            text_frame,
            font=("Consolas", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            borderwidth=0,
            relief="flat",
            wrap=tk.WORD
        )
        log_text.pack(fill="both", expand=True)
        
        # Buscar logs
        logs_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs")
        latest_log = os.path.join(logs_dir, "latest.log")
        
        if os.path.exists(latest_log):
            try:
                with open(latest_log, 'r', encoding='utf-8', errors='ignore') as f:
                    lines = f.readlines()
                    # Mostrar últimas 500 líneas
                    content = ''.join(lines[-500:])
                    log_text.insert(tk.END, content)
                    log_text.see(tk.END)
            except Exception as e:
                log_text.insert(tk.END, f"Error al leer log: {e}")
        else:
            log_text.insert(tk.END, "No hay logs disponibles todavía.\n")
            log_text.insert(tk.END, f"Buscando en: {logs_dir}")
        
        log_text.config(state=tk.DISABLED)
        
        # Frame de búsqueda
        search_frame = tk.Frame(logs_window, bg=self.color_fondo)
        search_frame.pack(pady=10, padx=20, fill="x")
        
        tk.Label(
            search_frame,
            text="Buscar:",
            font=("Segoe UI", 9),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        ).pack(side="left", padx=5)
        
        search_entry = tk.Entry(
            search_frame,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            relief="flat",
            width=30
        )
        search_entry.pack(side="left", padx=5)
        
        def buscar_en_logs():
            search_term = search_entry.get().strip().lower()
            if not search_term:
                return
            
            log_text.config(state=tk.NORMAL)
            log_text.tag_remove("highlight", "1.0", tk.END)
            
            content = log_text.get("1.0", tk.END)
            start = "1.0"
            
            while True:
                pos = log_text.search(search_term, start, tk.END, nocase=True)
                if not pos:
                    break
                end_pos = f"{pos}+{len(search_term)}c"
                log_text.tag_add("highlight", pos, end_pos)
                start = end_pos
            
            log_text.tag_config("highlight", background="yellow", foreground="black")
            log_text.config(state=tk.DISABLED)
            
            # Scroll al primer resultado
            if log_text.tag_ranges("highlight"):
                log_text.see("highlight.first")
        
        search_button = tk.Button(
            search_frame,
            text="🔍 Buscar",
            font=("Segoe UI", 9),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=buscar_en_logs,
            padx=10,
            pady=3
        )
        search_button.pack(side="left", padx=5)
        
        search_entry.bind('<Return>', lambda e: buscar_en_logs())
        
        # Botones
        buttons_frame = tk.Frame(logs_window, bg=self.color_fondo)
        buttons_frame.pack(pady=10)
        
        def refrescar_logs():
            log_text.config(state=tk.NORMAL)
            log_text.delete(1.0, tk.END)
            log_text.tag_remove("highlight", "1.0", tk.END)
            
            if os.path.exists(latest_log):
                try:
                    with open(latest_log, 'r', encoding='utf-8', errors='ignore') as f:
                        lines = f.readlines()
                        content = ''.join(lines[-500:])
                        log_text.insert(tk.END, content)
                        log_text.see(tk.END)
                except Exception as e:
                    log_text.insert(tk.END, f"Error al leer log: {e}")
            
            log_text.config(state=tk.DISABLED)
        
        refresh_button = tk.Button(
            buttons_frame,
            text="🔄 Actualizar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=refrescar_logs,
            padx=15,
            pady=8
        )
        refresh_button.pack(side="left", padx=5)
        
        close_button = tk.Button(
            buttons_frame,
            text="Cerrar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=logs_window.destroy,
            padx=15,
            pady=8
        )
        close_button.pack(side="left", padx=5)
    
    def mostrar_estadisticas(self):
        """Muestra una ventana con estadísticas de juego"""
        try:
            stats_window = tk.Toplevel(self.root)
            stats_window.title("Estadísticas")
            stats_window.geometry("500x450")
            stats_window.configure(bg=self.color_fondo)
            stats_window.transient(self.root)
            stats_window.grab_set()
            
            # Título
            title = tk.Label(
                stats_window,
                text="Estadísticas de Juego",
                font=("Segoe UI", 16, "bold"),
                fg=self.color_verde,
                bg=self.color_fondo
            )
            title.pack(pady=20)
            
            # Frame principal con scroll
            canvas = tk.Canvas(stats_window, bg=self.color_fondo, highlightthickness=0)
            scrollbar = tk.Scrollbar(stats_window, orient="vertical", command=canvas.yview)
            scrollable_frame = tk.Frame(canvas, bg=self.color_fondo)
            
            scrollable_frame.bind(
                "<Configure>",
                lambda e: canvas.configure(scrollregion=canvas.bbox("all"))
            )
            
            canvas.create_window((0, 0), window=scrollable_frame, anchor="nw")
            canvas.configure(yscrollcommand=scrollbar.set)
            
            canvas.pack(side="left", fill="both", expand=True)
            scrollbar.pack(side="right", fill="y")
            
            main_frame = scrollable_frame
            main_frame.pack(fill="both", expand=True, padx=30, pady=10)
            
            # Mods instalados
            mods_dir = os.path.join(minecraft_directorio, "mods")
            num_mods = 0
            try:
                if os.path.exists(mods_dir):
                    num_mods = len([f for f in os.listdir(mods_dir) if f.endswith('.jar')])
            except Exception:
                num_mods = 0
            
            # Obtener RAM desde la configuración
            ram_configurada = self.config.get('ram', 2.0)
            try:
                ram_value = float(ram_configurada)
                if ram_value.is_integer():
                    ram_display = f"{int(ram_value)} GB"
                else:
                    ram_display = f"{ram_value} GB"
            except (ValueError, TypeError):
                ram_display = "2.0 GB"
            
            # Obtener resolución
            resolution = self.config.get('resolution', {'width': 854, 'height': 480})
            res_width = resolution.get('width', 854) if isinstance(resolution, dict) else 854
            res_height = resolution.get('height', 480) if isinstance(resolution, dict) else 480
            
            # Obtener modo pantalla
            fullscreen_mode = self.config.get('fullscreen', False)
            modo_display = "Pantalla completa" if fullscreen_mode else "Ventana"
            
            stats = [
                ("Mods Instalados", str(num_mods)),
                ("RAM Configurada", ram_display),
                ("Resolución", f"{res_width}x{res_height}"),
                ("Modo", modo_display),
            ]
            
            # Tiempo de juego total
            total_playtime = self.config.get('total_playtime', 0)
            if total_playtime > 0:
                horas = int(total_playtime // 3600)
                minutos = int((total_playtime % 3600) // 60)
                tiempo_display = f"{horas}h {minutos}m"
            else:
                tiempo_display = "0h 0m"
            stats.append(("Tiempo Total", tiempo_display))
            
            # Sesiones totales
            session_history = self.config.get('session_history', [])
            stats.append(("Sesiones Totales", str(len(session_history))))
            
            # Última sesión
            last_session = self.config.get('last_session')
            if last_session:
                try:
                    last_date = datetime.fromisoformat(last_session)
                    stats.append(("Última Sesión", last_date.strftime("%Y-%m-%d %H:%M:%S")))
                except Exception:
                    stats.append(("Última Sesión", "No disponible"))
            else:
                stats.append(("Última Sesión", "Nunca"))
            
            # Crear labels de estadísticas
            for i, (label, value) in enumerate(stats):
                stat_frame = tk.Frame(main_frame, bg=self.color_fondo)
                stat_frame.pack(fill="x", pady=8)
                
                label_widget = tk.Label(
                    stat_frame,
                    text=f"{label}:",
                    font=("Segoe UI", 11),
                    fg=self.color_texto_secundario,
                    bg=self.color_fondo,
                    anchor="w"
                )
                label_widget.pack(side="left")
                
                value_widget = tk.Label(
                    stat_frame,
                    text=value,
                    font=("Segoe UI", 11, "bold"),
                    fg=self.color_verde,
                    bg=self.color_fondo,
                    anchor="e"
                )
                value_widget.pack(side="right")
            
            # Separador
            separator = tk.Frame(main_frame, bg=self.color_borde, height=1)
            separator.pack(fill="x", pady=15)
            
            # Información del sistema
            info_label = tk.Label(
                main_frame,
                text="Información del Sistema",
                font=("Segoe UI", 12, "bold"),
                fg=self.color_texto,
                bg=self.color_fondo
            )
            info_label.pack(pady=(0, 10))
            
            # Verificar Java
            try:
                result = subprocess.run(['java', '-version'], 
                                      capture_output=True, 
                                      timeout=3,
                                      text=True)
                if result.returncode == 0:
                    java_version = result.stderr.split('\n')[0].strip()
                    java_info = java_version[:50] + "..." if len(java_version) > 50 else java_version
                else:
                    java_info = "No detectado"
            except Exception:
                java_info = "No detectado"
            
            java_frame = tk.Frame(main_frame, bg=self.color_fondo)
            java_frame.pack(fill="x", pady=5)
            
            tk.Label(
                java_frame,
                text="Java:",
                font=("Segoe UI", 10),
                fg=self.color_texto_secundario,
                bg=self.color_fondo
            ).pack(side="left")
            
            tk.Label(
                java_frame,
                text=java_info,
                font=("Segoe UI", 9),
                fg=self.color_texto,
                bg=self.color_fondo
            ).pack(side="left", padx=(10, 0))
            
            # Versión de Minecraft
            version_frame = tk.Frame(main_frame, bg=self.color_fondo)
            version_frame.pack(fill="x", pady=5)
            
            tk.Label(
                version_frame,
                text="Versión Minecraft:",
                font=("Segoe UI", 10),
                fg=self.color_texto_secundario,
                bg=self.color_fondo
            ).pack(side="left")
            
            tk.Label(
                version_frame,
                text=self.version_fija if self.version_fija else "No instalada",
                font=("Segoe UI", 9),
                fg=self.color_texto,
                bg=self.color_fondo
            ).pack(side="left", padx=(10, 0))
            
            # Botón historial
            history_button = tk.Button(
                main_frame,
                text="📜 Ver Historial",
                font=("Segoe UI", 10),
                bg=self.color_entrada,
                fg=self.color_texto,
                activebackground=self.color_borde,
                relief="flat",
                cursor="hand2",
                command=lambda: (stats_window.destroy(), self.mostrar_historial_sesiones()),
                padx=20,
                pady=8
            )
            history_button.pack(pady=10)
            
            # Botón cerrar
            close_button = tk.Button(
                main_frame,
                text="Cerrar",
                font=("Segoe UI", 10),
                bg=self.color_entrada,
                fg=self.color_texto,
                activebackground=self.color_borde,
                relief="flat",
                cursor="hand2",
                command=stats_window.destroy,
                padx=30,
                pady=10
            )
            close_button.pack(pady=10)
        
        except Exception as e:
            messagebox.showerror("Error", f"Error al mostrar estadísticas:\n{e}")
    
    def mostrar_menu_mods(self):
        """Muestra un menú para elegir entre instalar desde ZIP local o URL"""
        menu_window = tk.Toplevel(self.root)
        menu_window.title("Instalar Mods")
        menu_window.geometry("400x200")
        menu_window.configure(bg=self.color_fondo)
        menu_window.transient(self.root)
        menu_window.grab_set()
        
        title = tk.Label(
            menu_window,
            text="Instalar Mods",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=20)
        
        buttons_frame = tk.Frame(menu_window, bg=self.color_fondo)
        buttons_frame.pack(pady=20)
        
        tk.Button(
            buttons_frame,
            text="📁 Desde archivo ZIP local",
            font=("Segoe UI", 10),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=lambda: (menu_window.destroy(), self.seleccionar_zip_local()),
            padx=20,
            pady=10,
            width=25
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="🌐 Desde URL",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=lambda: (menu_window.destroy(), self.descargar_mods_url()),
            padx=20,
            pady=10,
            width=25
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="Cancelar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto_secundario,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=menu_window.destroy,
            padx=20,
            pady=5,
            width=25
        ).pack(pady=5)
    
    def descargar_mods_url(self):
        """Permite descargar mods desde una URL"""
        url_window = tk.Toplevel(self.root)
        url_window.title("Descargar Mods desde URL")
        url_window.geometry("500x150")
        url_window.configure(bg=self.color_fondo)
        url_window.transient(self.root)
        url_window.grab_set()
        
        tk.Label(
            url_window,
            text="URL del archivo ZIP de mods:",
            font=("Segoe UI", 10),
            fg=self.color_texto,
            bg=self.color_fondo
        ).pack(pady=10)
        
        url_entry = tk.Entry(
            url_window,
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            relief="flat",
            width=50
        )
        url_entry.pack(pady=10, padx=20, fill="x")
        
        def descargar():
            url = url_entry.get().strip()
            if not url:
                messagebox.showwarning("Advertencia", "Ingresa una URL válida")
                return
            
            url_window.destroy()
            self.mostrar_progreso(True)
            self.actualizar_estado("Descargando mods desde URL...", self.color_verde)
            
            try:
                # Descargar el archivo
                response = requests.get(url, stream=True, timeout=60)
                response.raise_for_status()
                
                # Crear directorio de mods
                mods_dir = os.path.join(minecraft_directorio, "mods")
                os.makedirs(mods_dir, exist_ok=True)
                
                # Guardar en un archivo temporal
                temp_zip = os.path.join(tempfile.gettempdir(), f"mods_{int(time.time())}.zip")
                with open(temp_zip, 'wb') as f:
                    for chunk in response.iter_content(chunk_size=8192):
                        if chunk:
                            f.write(chunk)
                
                # Extraer el ZIP
                with zipfile.ZipFile(temp_zip, 'r') as zip_ref:
                    zip_ref.extractall(mods_dir)
                
                # Eliminar archivo temporal
                os.remove(temp_zip)
                
                # Contar mods extraídos
                mods_extraidos = len([f for f in os.listdir(mods_dir) if f.endswith('.jar')])
                
                if mods_extraidos > 0:
                    self.actualizar_estado(f"Mods instalados: {mods_extraidos} mods", self.color_verde)
                else:
                    self.actualizar_estado("Advertencia: No se encontraron mods en el ZIP", "orange")
                    messagebox.showwarning("Advertencia", "No se encontraron archivos .jar en el ZIP descargado.")
            
            except Exception as e:
                error_msg = str(e)
                self.actualizar_estado("Error", "red")
                messagebox.showerror("Error", f"Error al descargar mods desde URL:\n{error_msg}")
            finally:
                self.mostrar_progreso(False)
        
        buttons_frame = tk.Frame(url_window, bg=self.color_fondo)
        buttons_frame.pack(pady=10)
        
        tk.Button(
            buttons_frame,
            text="Descargar",
            font=("Segoe UI", 10, "bold"),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=descargar,
            padx=20,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Cancelar",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=url_window.destroy,
            padx=20,
            pady=5
        ).pack(side="left", padx=5)
    
    def gestionar_perfiles(self):
        """Gestiona múltiples perfiles de usuario"""
        profiles_window = tk.Toplevel(self.root)
        profiles_window.title("Gestión de Perfiles")
        profiles_window.geometry("500x400")
        profiles_window.configure(bg=self.color_fondo)
        profiles_window.transient(self.root)
        profiles_window.grab_set()
        
        title = tk.Label(
            profiles_window,
            text="Perfiles de Usuario",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=10)
        
        # Frame con lista de perfiles
        list_frame = tk.Frame(profiles_window, bg=self.color_fondo)
        list_frame.pack(fill="both", expand=True, padx=20, pady=10)
        
        scrollbar = tk.Scrollbar(list_frame, bg=self.color_entrada, troughcolor=self.color_borde)
        scrollbar.pack(side="right", fill="y")
        
        profiles_listbox = tk.Listbox(
            list_frame,
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            selectbackground=self.color_verde,
            selectforeground="white",
            borderwidth=0,
            highlightthickness=0,
            yscrollcommand=scrollbar.set
        )
        profiles_listbox.pack(side="left", fill="both", expand=True)
        scrollbar.config(command=profiles_listbox.yview)
        
        # Cargar perfiles
        def cargar_perfiles():
            profiles_listbox.delete(0, tk.END)
            for profile_name, profile_data in self.config.get('profiles', {}).items():
                username = profile_data.get('username', 'Player')
                current = " (Actual)" if profile_name == self.config.get('current_profile', 'default') else ""
                profiles_listbox.insert(tk.END, f"{profile_name}: {username}{current}")
        
        cargar_perfiles()
        
        # Frame de entrada para nuevo perfil
        input_frame = tk.Frame(profiles_window, bg=self.color_fondo)
        input_frame.pack(pady=10, padx=20, fill="x")
        
        tk.Label(
            input_frame,
            text="Nombre del perfil:",
            font=("Segoe UI", 9),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        ).pack(side="left", padx=5)
        
        profile_name_entry = tk.Entry(
            input_frame,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            relief="flat",
            width=15
        )
        profile_name_entry.pack(side="left", padx=5)
        
        tk.Label(
            input_frame,
            text="Usuario:",
            font=("Segoe UI", 9),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        ).pack(side="left", padx=5)
        
        profile_username_entry = tk.Entry(
            input_frame,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            relief="flat",
            width=15
        )
        profile_username_entry.pack(side="left", padx=5)
        
        def crear_perfil():
            name = profile_name_entry.get().strip()
            username = profile_username_entry.get().strip()
            if not name or not username:
                messagebox.showwarning("Advertencia", "Completa ambos campos")
                return
            
            if name in self.config.get('profiles', {}):
                messagebox.showwarning("Advertencia", "Ya existe un perfil con ese nombre")
                return
            
            if 'profiles' not in self.config:
                self.config['profiles'] = {}
            
            self.config['profiles'][name] = {'username': username}
            self.guardar_configuracion()
            cargar_perfiles()
            profile_name_entry.delete(0, tk.END)
            profile_username_entry.delete(0, tk.END)
        
        def usar_perfil():
            seleccion = profiles_listbox.curselection()
            if not seleccion:
                messagebox.showwarning("Advertencia", "Selecciona un perfil")
                return
            
            item = profiles_listbox.get(seleccion[0])
            profile_name = item.split(':')[0]
            
            if profile_name in self.config.get('profiles', {}):
                self.config['current_profile'] = profile_name
                profile_data = self.config['profiles'][profile_name]
                self.username_entry.delete(0, tk.END)
                self.username_entry.insert(0, profile_data.get('username', 'Player'))
                self.guardar_configuracion()
                cargar_perfiles()
        
        def eliminar_perfil():
            seleccion = profiles_listbox.curselection()
            if not seleccion:
                messagebox.showwarning("Advertencia", "Selecciona un perfil")
                return
            
            item = profiles_listbox.get(seleccion[0])
            profile_name = item.split(':')[0]
            
            if profile_name == 'default':
                messagebox.showwarning("Advertencia", "No se puede eliminar el perfil por defecto")
                return
            
            respuesta = messagebox.askyesno("Confirmar", f"¿Eliminar el perfil '{profile_name}'?")
            if respuesta:
                del self.config['profiles'][profile_name]
                if self.config.get('current_profile') == profile_name:
                    self.config['current_profile'] = 'default'
                self.guardar_configuracion()
                cargar_perfiles()
        
        # Botones
        buttons_frame = tk.Frame(profiles_window, bg=self.color_fondo)
        buttons_frame.pack(pady=10)
        
        tk.Button(
            buttons_frame,
            text="Crear",
            font=("Segoe UI", 9),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=crear_perfil,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Usar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=usar_perfil,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Eliminar",
            font=("Segoe UI", 9),
            bg="#d32f2f",
            fg="white",
            activebackground="#b71c1c",
            relief="flat",
            cursor="hand2",
            command=eliminar_perfil,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Cerrar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=profiles_window.destroy,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
    
    def gestionar_servidores(self):
        """Gestiona servidores favoritos"""
        servers_window = tk.Toplevel(self.root)
        servers_window.title("Servidores Favoritos")
        servers_window.geometry("600x450")
        servers_window.configure(bg=self.color_fondo)
        servers_window.transient(self.root)
        servers_window.grab_set()
        
        title = tk.Label(
            servers_window,
            text="Servidores Favoritos",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=10)
        
        # Frame con lista de servidores
        list_frame = tk.Frame(servers_window, bg=self.color_fondo)
        list_frame.pack(fill="both", expand=True, padx=20, pady=10)
        
        scrollbar = tk.Scrollbar(list_frame, bg=self.color_entrada, troughcolor=self.color_borde)
        scrollbar.pack(side="right", fill="y")
        
        servers_listbox = tk.Listbox(
            list_frame,
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            selectbackground=self.color_verde,
            selectforeground="white",
            borderwidth=0,
            highlightthickness=0,
            yscrollcommand=scrollbar.set
        )
        servers_listbox.pack(side="left", fill="both", expand=True)
        scrollbar.config(command=servers_listbox.yview)
        
        def cargar_servidores():
            servers_listbox.delete(0, tk.END)
            for server in self.config.get('servers', []):
                name = server.get('name', 'Sin nombre')
                ip = server.get('ip', '')
                servers_listbox.insert(tk.END, f"{name} - {ip}")
        
        cargar_servidores()
        
        # Frame de entrada para nuevo servidor
        input_frame = tk.Frame(servers_window, bg=self.color_fondo)
        input_frame.pack(pady=10, padx=20, fill="x")
        
        tk.Label(
            input_frame,
            text="Nombre:",
            font=("Segoe UI", 9),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        ).pack(side="left", padx=5)
        
        server_name_entry = tk.Entry(
            input_frame,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            relief="flat",
            width=20
        )
        server_name_entry.pack(side="left", padx=5)
        
        tk.Label(
            input_frame,
            text="IP:Puerto:",
            font=("Segoe UI", 9),
            fg=self.color_texto_secundario,
            bg=self.color_fondo
        ).pack(side="left", padx=5)
        
        server_ip_entry = tk.Entry(
            input_frame,
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            insertbackground=self.color_verde,
            relief="flat",
            width=20
        )
        server_ip_entry.pack(side="left", padx=5)
        
        def agregar_servidor():
            name = server_name_entry.get().strip()
            ip = server_ip_entry.get().strip()
            if not name or not ip:
                messagebox.showwarning("Advertencia", "Completa ambos campos")
                return
            
            if 'servers' not in self.config:
                self.config['servers'] = []
            
            self.config['servers'].append({'name': name, 'ip': ip})
            self.guardar_configuracion()
            cargar_servidores()
            server_name_entry.delete(0, tk.END)
            server_ip_entry.delete(0, tk.END)
        
        def eliminar_servidor():
            seleccion = servers_listbox.curselection()
            if not seleccion:
                messagebox.showwarning("Advertencia", "Selecciona un servidor")
                return
            
            idx = seleccion[0]
            respuesta = messagebox.askyesno("Confirmar", "¿Eliminar este servidor?")
            if respuesta:
                self.config['servers'].pop(idx)
                self.guardar_configuracion()
                cargar_servidores()
        
        # Botones
        buttons_frame = tk.Frame(servers_window, bg=self.color_fondo)
        buttons_frame.pack(pady=10)
        
        tk.Button(
            buttons_frame,
            text="Agregar",
            font=("Segoe UI", 9),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=agregar_servidor,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Eliminar",
            font=("Segoe UI", 9),
            bg="#d32f2f",
            fg="white",
            activebackground="#b71c1c",
            relief="flat",
            cursor="hand2",
            command=eliminar_servidor,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Cerrar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=servers_window.destroy,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
    
    def gestionar_backup(self):
        """Gestiona backups de mods y configuración"""
        backup_window = tk.Toplevel(self.root)
        backup_window.title("Gestión de Backup")
        backup_window.geometry("500x350")
        backup_window.configure(bg=self.color_fondo)
        backup_window.transient(self.root)
        backup_window.grab_set()
        
        title = tk.Label(
            backup_window,
            text="Backup y Restauración",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=20)
        
        def crear_backup():
            try:
                backup_dir = filedialog.askdirectory(title="Seleccionar carpeta para guardar backup")
                if not backup_dir:
                    return
                
                timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                backup_name = f"minecraft_backup_{timestamp}"
                backup_path = os.path.join(backup_dir, backup_name)
                os.makedirs(backup_path, exist_ok=True)
                
                # Backup de mods
                mods_dir = os.path.join(minecraft_directorio, "mods")
                if os.path.exists(mods_dir):
                    backup_mods = os.path.join(backup_path, "mods")
                    shutil.copytree(mods_dir, backup_mods)
                
                # Backup de configuración
                shutil.copy2(config_file, os.path.join(backup_path, "launcher_config.json"))
            except Exception as e:
                messagebox.showerror("Error", f"Error al crear backup:\n{e}")
        
        def restaurar_backup():
            try:
                backup_dir = filedialog.askdirectory(title="Seleccionar carpeta del backup")
                if not backup_dir:
                    return
                
                respuesta = messagebox.askyesno(
                    "Confirmar",
                    "¿Restaurar este backup? Esto reemplazará tus mods y configuración actuales."
                )
                if not respuesta:
                    return
                
                # Restaurar mods
                backup_mods = os.path.join(backup_dir, "mods")
                if os.path.exists(backup_mods):
                    mods_dir = os.path.join(minecraft_directorio, "mods")
                    if os.path.exists(mods_dir):
                        shutil.rmtree(mods_dir)
                    shutil.copytree(backup_mods, mods_dir)
                
                # Restaurar configuración
                backup_config = os.path.join(backup_dir, "launcher_config.json")
                if os.path.exists(backup_config):
                    shutil.copy2(backup_config, config_file)
                    self.config = self.cargar_configuracion()
                    self.aplicar_configuracion()
                
                backup_window.destroy()
            except Exception as e:
                messagebox.showerror("Error", f"Error al restaurar backup:\n{e}")
        
        def exportar_config():
            try:
                archivo = filedialog.asksaveasfilename(
                    title="Exportar configuración",
                    defaultextension=".json",
                    filetypes=[("JSON", "*.json"), ("Todos", "*.*")]
                )
                if not archivo:
                    return
                
                shutil.copy2(config_file, archivo)
            except Exception as e:
                messagebox.showerror("Error", f"Error al exportar:\n{e}")
        
        def importar_config():
            try:
                archivo = filedialog.askopenfilename(
                    title="Importar configuración",
                    filetypes=[("JSON", "*.json"), ("Todos", "*.*")]
                )
                if not archivo:
                    return
                
                respuesta = messagebox.askyesno(
                    "Confirmar",
                    "¿Importar esta configuración? Esto reemplazará tu configuración actual."
                )
                if not respuesta:
                    return
                
                shutil.copy2(archivo, config_file)
                self.config = self.cargar_configuracion()
                self.aplicar_configuracion()
                
                backup_window.destroy()
            except Exception as e:
                messagebox.showerror("Error", f"Error al importar:\n{e}")
        
        buttons_frame = tk.Frame(backup_window, bg=self.color_fondo)
        buttons_frame.pack(pady=20)
        
        tk.Button(
            buttons_frame,
            text="💾 Crear Backup",
            font=("Segoe UI", 10),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=crear_backup,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="🔄 Restaurar Backup",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=restaurar_backup,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="📤 Exportar Config",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=exportar_config,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="📥 Importar Config",
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=importar_config,
            padx=20,
            pady=10,
            width=20
        ).pack(pady=5)
        
        tk.Button(
            buttons_frame,
            text="Cerrar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto_secundario,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=backup_window.destroy,
            padx=20,
            pady=5,
            width=20
        ).pack(pady=5)
    
    def iniciar_tracking_tiempo(self):
        """Inicia el tracking de tiempo de juego"""
        if self.playtime_tracker and self.playtime_tracker.is_alive():
            return
        
        def track_tiempo():
            while True:
                try:
                    if self.game_process:
                        # Verificar si el proceso sigue activo
                        try:
                            proceso = psutil.Process(self.game_process)
                            if proceso.is_running():
                                # El juego está corriendo, actualizar tiempo
                                if self.config.get('session_start'):
                                    inicio = datetime.fromisoformat(self.config['session_start'])
                                    tiempo_transcurrido = (datetime.now() - inicio).total_seconds()
                                    self.config['total_playtime'] = self.config.get('total_playtime', 0) + tiempo_transcurrido
                                    self.config['session_start'] = datetime.now().isoformat()
                                    self.guardar_configuracion()
                            else:
                                # El proceso terminó
                                self.game_process = None
                                self.config['game_process'] = None
                                self.config['last_session'] = datetime.now().isoformat()
                                if self.config.get('session_start'):
                                    inicio = datetime.fromisoformat(self.config['session_start'])
                                    tiempo_transcurrido = (datetime.now() - inicio).total_seconds()
                                    self.config['total_playtime'] = self.config.get('total_playtime', 0) + tiempo_transcurrido
                                    self.config['session_start'] = None
                                self.guardar_configuracion()
                        except (psutil.NoSuchProcess, psutil.AccessDenied):
                            # El proceso no existe o no se puede acceder
                            self.game_process = None
                            self.config['game_process'] = None
                            self.config['last_session'] = datetime.now().isoformat()
                            if self.config.get('session_start'):
                                inicio = datetime.fromisoformat(self.config['session_start'])
                                tiempo_transcurrido = (datetime.now() - inicio).total_seconds()
                                self.config['total_playtime'] = self.config.get('total_playtime', 0) + tiempo_transcurrido
                                self.config['session_start'] = None
                                
                                # Guardar en historial
                                if 'session_history' not in self.config:
                                    self.config['session_history'] = []
                                self.config['session_history'].append({
                                    'date': datetime.now().isoformat(),
                                    'duration': tiempo_transcurrido
                                })
                                # Mantener solo últimas 100 sesiones
                                if len(self.config['session_history']) > 100:
                                    self.config['session_history'] = self.config['session_history'][-100:]
                            self.guardar_configuracion()
                    time.sleep(60)  # Actualizar cada minuto
                except Exception as e:
                    print(f"Error en tracking de tiempo: {e}")
                    time.sleep(60)
        
        self.playtime_tracker = threading.Thread(target=track_tiempo, daemon=True)
        self.playtime_tracker.start()
    
    def aplicar_tema(self, tema):
        """Aplica un tema de colores"""
        temas = {
            'dark': {
                'fondo': "#0d0d0d",
                'verde': "#4CAF50",
                'verde_oscuro': "#388e3c",
                'texto': "#ffffff",
                'texto_secundario': "#888888",
                'entrada': "#1a1a1a",
                'borde': "#2d2d2d"
            },
            'light': {
                'fondo': "#f5f5f5",
                'verde': "#4CAF50",
                'verde_oscuro': "#388e3c",
                'texto': "#212121",
                'texto_secundario': "#757575",
                'entrada': "#ffffff",
                'borde': "#e0e0e0"
            },
            'blue': {
                'fondo': "#0a1929",
                'verde': "#2196F3",
                'verde_oscuro': "#1976D2",
                'texto': "#ffffff",
                'texto_secundario': "#90caf9",
                'entrada': "#1a2332",
                'borde': "#2d3a4e"
            },
            'purple': {
                'fondo': "#1a1a2e",
                'verde': "#9c27b0",
                'verde_oscuro': "#7b1fa2",
                'texto': "#ffffff",
                'texto_secundario': "#ba68c8",
                'entrada': "#2a2a3e",
                'borde': "#3d3d52"
            }
        }
        
        if tema in temas:
            self.color_fondo = temas[tema]['fondo']
            self.color_verde = temas[tema]['verde']
            self.color_verde_oscuro = temas[tema]['verde_oscuro']
            self.color_texto = temas[tema]['texto']
            self.color_texto_secundario = temas[tema]['texto_secundario']
            self.color_entrada = temas[tema]['entrada']
            self.color_borde = temas[tema]['borde']
            self.tema_actual = tema
            
            # Actualizar interfaz si ya está creada
            if hasattr(self, 'container'):
                self.actualizar_colores_interfaz()
    
    def actualizar_colores_interfaz(self):
        """Actualiza los colores de todos los widgets de la interfaz principal"""
        try:
            # Actualizar root
            self.root.configure(bg=self.color_fondo)
            
            # Actualizar todos los frames
            if hasattr(self, 'all_frames'):
                for frame in self.all_frames:
                    if frame:
                        frame.configure(bg=self.color_fondo)
            
            # Actualizar título
            if hasattr(self, 'title_label'):
                self.title_label.configure(bg=self.color_fondo, fg=self.color_verde)
            
            # Actualizar version label
            if hasattr(self, 'version_label'):
                self.version_label.configure(bg=self.color_fondo, fg=self.color_texto_secundario)
            
            # Actualizar username entry
            if hasattr(self, 'username_entry'):
                self.username_entry.configure(bg=self.color_entrada, fg=self.color_texto, 
                                             insertbackground=self.color_verde,
                                             highlightbackground=self.color_borde,
                                             highlightcolor=self.color_verde)
            
            # Actualizar RAM labels
            if hasattr(self, 'ram_label'):
                self.ram_label.configure(bg=self.color_fondo, fg=self.color_texto_secundario)
            if hasattr(self, 'ram_value_label'):
                self.ram_value_label.configure(bg=self.color_fondo, fg=self.color_verde)
            if hasattr(self, 'hint_label'):
                self.hint_label.configure(bg=self.color_fondo, fg=self.color_texto_secundario)
            
            # Actualizar play button
            if hasattr(self, 'play_button'):
                self.play_button.configure(bg=self.color_verde, activebackground=self.color_verde_oscuro)
            
            # Actualizar status label
            if hasattr(self, 'status_label'):
                self.status_label.configure(bg=self.color_fondo, fg=self.color_texto_secundario)
            
            # Actualizar barra de progreso
            if hasattr(self, 'progress'):
                style = ttk.Style()
                style.configure("TProgressbar",
                               background=self.color_verde,
                               troughcolor=self.color_entrada,
                               borderwidth=0,
                               lightcolor=self.color_verde,
                               darkcolor=self.color_verde,
                               thickness=3)
            
            # Actualizar todos los botones
            buttons_to_update = [
                'select_zip_button', 'manage_mods_button', 'advanced_button', 'logs_button',
                'stats_button', 'profiles_button', 'servers_button', 'backup_button',
                'theme_button', 'system_button', 'texturepacks_button', 'verify_button'
            ]
            
            for btn_name in buttons_to_update:
                if hasattr(self, btn_name):
                    btn = getattr(self, btn_name)
                    if btn:
                        btn.configure(bg=self.color_entrada, fg=self.color_texto_secundario,
                                    activebackground=self.color_borde, activeforeground=self.color_texto)
            
        except Exception as e:
            print(f"Error al actualizar colores: {e}")
    
    def gestionar_temas(self):
        """Gestiona temas personalizables"""
        theme_window = tk.Toplevel(self.root)
        theme_window.title("Temas")
        theme_window.geometry("500x400")
        theme_window.configure(bg=self.color_fondo)
        theme_window.transient(self.root)
        theme_window.grab_set()
        
        title = tk.Label(
            theme_window,
            text="Seleccionar Tema",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=20)
        
        themes_frame = tk.Frame(theme_window, bg=self.color_fondo)
        themes_frame.pack(pady=20, padx=20, fill="both", expand=True)
        
        temas_disponibles = [
            ("🌙 Oscuro", "dark"),
            ("☀️ Claro", "light"),
            ("🔵 Azul", "blue"),
            ("🟣 Morado", "purple")
        ]
        
        def aplicar_tema_seleccionado(tema):
            self.config['theme'] = tema
            self.guardar_configuracion()
            self.aplicar_tema(tema)
            theme_window.destroy()
        
        for i, (nombre, tema_id) in enumerate(temas_disponibles):
            is_current = tema_id == self.tema_actual
            btn_text = f"{nombre} {'✓' if is_current else ''}"
            
            btn = tk.Button(
                themes_frame,
                text=btn_text,
                font=("Segoe UI", 11),
                bg=self.color_verde if is_current else self.color_entrada,
                fg="white" if is_current else self.color_texto,
                activebackground=self.color_verde_oscuro if is_current else self.color_borde,
                relief="flat",
                cursor="hand2",
                command=lambda t=tema_id: aplicar_tema_seleccionado(t),
                padx=20,
                pady=15,
                width=25
            )
            btn.pack(pady=5)
        
        tk.Button(
            themes_frame,
            text="Cerrar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto_secundario,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=theme_window.destroy,
            padx=20,
            pady=5,
            width=25
        ).pack(pady=10)
    
    def mostrar_info_sistema(self):
        """Muestra información del sistema"""
        try:
            system_window = tk.Toplevel(self.root)
            system_window.title("Información del Sistema")
            system_window.geometry("600x500")
            system_window.configure(bg=self.color_fondo)
            system_window.transient(self.root)
            system_window.grab_set()
            
            title = tk.Label(
                system_window,
                text="Información del Sistema",
                font=("Segoe UI", 14, "bold"),
                fg=self.color_verde,
                bg=self.color_fondo
            )
            title.pack(pady=20)
            
            canvas = tk.Canvas(system_window, bg=self.color_fondo, highlightthickness=0)
            scrollbar = tk.Scrollbar(system_window, orient="vertical", command=canvas.yview)
            scrollable_frame = tk.Frame(canvas, bg=self.color_fondo)
            
            scrollable_frame.bind(
                "<Configure>",
                lambda e: canvas.configure(scrollregion=canvas.bbox("all"))
            )
            
            canvas.create_window((0, 0), window=scrollable_frame, anchor="nw")
            canvas.configure(yscrollcommand=scrollbar.set)
            
            canvas.pack(side="left", fill="both", expand=True)
            scrollbar.pack(side="right", fill="y")
            
            main_frame = scrollable_frame
            main_frame.pack(fill="both", expand=True, padx=30, pady=10)
            
            # Información del sistema
            import platform
            
            # CPU
            try:
                cpu_percent = psutil.cpu_percent(interval=1)
                cpu_count = psutil.cpu_count()
                cpu_freq = psutil.cpu_freq()
                cpu_info = f"{cpu_count} núcleos, {cpu_percent}% uso"
                if cpu_freq:
                    cpu_info += f", {cpu_freq.current:.0f} MHz"
            except:
                cpu_info = "No disponible"
            
            # RAM
            try:
                ram = psutil.virtual_memory()
                ram_total = ram.total / (1024**3)  # GB
                ram_used = ram.used / (1024**3)
                ram_percent = ram.percent
                ram_info = f"{ram_used:.1f} GB / {ram_total:.1f} GB ({ram_percent}%)"
            except:
                ram_info = "No disponible"
            
            # Sistema operativo
            os_info = f"{platform.system()} {platform.release()} ({platform.machine()})"
            
            # Java
            try:
                result = subprocess.run(['java', '-version'], 
                                      capture_output=True, 
                                      timeout=3,
                                      text=True)
                if result.returncode == 0:
                    java_version = result.stderr.split('\n')[0].strip()
                    java_info = java_version[:60] + "..." if len(java_version) > 60 else java_version
                else:
                    java_info = "No detectado"
            except:
                java_info = "No detectado"
            
            # Disco
            try:
                disk = psutil.disk_usage(minecraft_directorio)
                disk_total = disk.total / (1024**3)
                disk_used = disk.used / (1024**3)
                disk_free = disk.free / (1024**3)
                disk_info = f"{disk_used:.1f} GB / {disk_total:.1f} GB (Libre: {disk_free:.1f} GB)"
            except:
                disk_info = "No disponible"
            
            stats = [
                ("Sistema Operativo", os_info),
                ("CPU", cpu_info),
                ("RAM", ram_info),
                ("Disco", disk_info),
                ("Java", java_info),
            ]
            
            for label, value in stats:
                stat_frame = tk.Frame(main_frame, bg=self.color_fondo)
                stat_frame.pack(fill="x", pady=8)
                
                tk.Label(
                    stat_frame,
                    text=f"{label}:",
                    font=("Segoe UI", 11),
                    fg=self.color_texto_secundario,
                    bg=self.color_fondo,
                    anchor="w"
                ).pack(side="left")
                
                tk.Label(
                    stat_frame,
                    text=value,
                    font=("Segoe UI", 11, "bold"),
                    fg=self.color_verde,
                    bg=self.color_fondo,
                    anchor="e"
                ).pack(side="right")
            
            # Botón cerrar
            tk.Button(
                main_frame,
                text="Cerrar",
                font=("Segoe UI", 10),
                bg=self.color_entrada,
                fg=self.color_texto,
                activebackground=self.color_borde,
                relief="flat",
                cursor="hand2",
                command=system_window.destroy,
                padx=30,
                pady=10
            ).pack(pady=20)
        
        except Exception as e:
            messagebox.showerror("Error", f"Error al mostrar información del sistema:\n{e}")
    
    def verificar_integridad_mods(self):
        """Verifica la integridad de los mods instalados"""
        mods_dir = os.path.join(minecraft_directorio, "mods")
        if not os.path.exists(mods_dir):
            return
        
        mods = [f for f in os.listdir(mods_dir) if f.endswith('.jar')]
        if not mods:
            return
        
        corruptos = []
        validos = []
        
        self.mostrar_progreso(True)
        self.actualizar_estado("Verificando mods...", self.color_verde)
        
        for mod in mods:
            mod_path = os.path.join(mods_dir, mod)
            try:
                # Intentar abrir como ZIP (los JARs son ZIPs)
                with zipfile.ZipFile(mod_path, 'r') as z:
                    # Verificar que se puede leer
                    z.testzip()
                validos.append(mod)
            except:
                corruptos.append(mod)
        
        self.mostrar_progreso(False)
        
        if corruptos:
            mensaje = f"Se encontraron {len(corruptos)} mod(s) corrupto(s):\n\n"
            mensaje += "\n".join(corruptos[:10])
            if len(corruptos) > 10:
                mensaje += f"\n... y {len(corruptos) - 10} más"
            
            respuesta = messagebox.askyesno(
                "Mods Corruptos",
                f"{mensaje}\n\n¿Deseas eliminar los mods corruptos?"
            )
            if respuesta:
                for mod in corruptos:
                    try:
                        os.remove(os.path.join(mods_dir, mod))
                    except:
                        pass
        else:
            pass
    
    def gestionar_texture_packs(self):
        """Gestiona texture packs"""
        texturepacks_dir = os.path.join(minecraft_directorio, "resourcepacks")
        os.makedirs(texturepacks_dir, exist_ok=True)
        
        packs_window = tk.Toplevel(self.root)
        packs_window.title("Texture Packs")
        packs_window.geometry("600x500")
        packs_window.configure(bg=self.color_fondo)
        packs_window.transient(self.root)
        packs_window.grab_set()
        
        title = tk.Label(
            packs_window,
            text="Texture Packs",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=10)
        
        list_frame = tk.Frame(packs_window, bg=self.color_fondo)
        list_frame.pack(fill="both", expand=True, padx=20, pady=10)
        
        scrollbar = tk.Scrollbar(list_frame, bg=self.color_entrada, troughcolor=self.color_borde)
        scrollbar.pack(side="right", fill="y")
        
        packs_listbox = tk.Listbox(
            list_frame,
            font=("Segoe UI", 10),
            bg=self.color_entrada,
            fg=self.color_texto,
            selectbackground=self.color_verde,
            selectforeground="white",
            borderwidth=0,
            highlightthickness=0,
            yscrollcommand=scrollbar.set
        )
        packs_listbox.pack(side="left", fill="both", expand=True)
        scrollbar.config(command=packs_listbox.yview)
        
        def cargar_packs():
            packs_listbox.delete(0, tk.END)
            if os.path.exists(texturepacks_dir):
                for item in os.listdir(texturepacks_dir):
                    item_path = os.path.join(texturepacks_dir, item)
                    if os.path.isdir(item_path) or item.endswith('.zip'):
                        packs_listbox.insert(tk.END, item)
        
        cargar_packs()
        
        def instalar_pack():
            archivo = filedialog.askopenfilename(
                title="Seleccionar texture pack",
                filetypes=[("ZIP", "*.zip"), ("Todos", "*.*")]
            )
            if archivo:
                try:
                    shutil.copy2(archivo, os.path.join(texturepacks_dir, os.path.basename(archivo)))
                    cargar_packs()
                except Exception as e:
                    messagebox.showerror("Error", f"Error al instalar:\n{e}")
        
        def abrir_carpeta():
            try:
                if os.name == 'nt':
                    os.startfile(texturepacks_dir)
                else:
                    subprocess.Popen(['xdg-open' if os.name != 'darwin' else 'open', texturepacks_dir])
            except Exception as e:
                messagebox.showerror("Error", f"No se pudo abrir la carpeta:\n{e}")
        
        buttons_frame = tk.Frame(packs_window, bg=self.color_fondo)
        buttons_frame.pack(pady=10)
        
        tk.Button(
            buttons_frame,
            text="Instalar Pack",
            font=("Segoe UI", 9),
            bg=self.color_verde,
            fg="white",
            activebackground=self.color_verde_oscuro,
            relief="flat",
            cursor="hand2",
            command=instalar_pack,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Abrir Carpeta",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=abrir_carpeta,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
        
        tk.Button(
            buttons_frame,
            text="Cerrar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=packs_window.destroy,
            padx=15,
            pady=5
        ).pack(side="left", padx=5)
    
    def verificar_auto_backup(self):
        """Verifica si se debe hacer auto-backup"""
        if not self.config.get('auto_backup_enabled', False):
            return
        
        last_backup = self.config.get('last_backup')
        interval = self.config.get('auto_backup_interval', 7)
        
        if last_backup:
            try:
                last_date = datetime.fromisoformat(last_backup)
                days_since = (datetime.now() - last_date).days
                if days_since < interval:
                    return
            except:
                pass
        
        # Hacer backup
        try:
            backup_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "backups")
            os.makedirs(backup_dir, exist_ok=True)
            
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            backup_name = f"auto_backup_{timestamp}"
            backup_path = os.path.join(backup_dir, backup_name)
            os.makedirs(backup_path, exist_ok=True)
            
            # Backup de mods
            mods_dir = os.path.join(minecraft_directorio, "mods")
            if os.path.exists(mods_dir):
                backup_mods = os.path.join(backup_path, "mods")
                shutil.copytree(mods_dir, backup_mods)
            
            # Backup de configuración
            shutil.copy2(config_file, os.path.join(backup_path, "launcher_config.json"))
            
            self.config['last_backup'] = datetime.now().isoformat()
            self.guardar_configuracion()
            
        except Exception as e:
            print(f"Error en auto-backup: {e}")
    
    def configurar_atajos(self):
        """Configura atajos de teclado"""
        self.root.bind('<Control-q>', lambda e: self.root.quit())
        self.root.bind('<F5>', lambda e: self.verificar_version_instalada())
        self.root.bind('<Control-s>', lambda e: self.guardar_configuracion())
    
    def mostrar_historial_sesiones(self):
        """Muestra historial de sesiones de juego"""
        history_window = tk.Toplevel(self.root)
        history_window.title("Historial de Sesiones")
        history_window.geometry("700x500")
        history_window.configure(bg=self.color_fondo)
        history_window.transient(self.root)
        history_window.grab_set()
        
        title = tk.Label(
            history_window,
            text="Historial de Sesiones",
            font=("Segoe UI", 14, "bold"),
            fg=self.color_verde,
            bg=self.color_fondo
        )
        title.pack(pady=10)
        
        list_frame = tk.Frame(history_window, bg=self.color_fondo)
        list_frame.pack(fill="both", expand=True, padx=20, pady=10)
        
        scrollbar = tk.Scrollbar(list_frame, bg=self.color_entrada, troughcolor=self.color_borde)
        scrollbar.pack(side="right", fill="y")
        
        history_listbox = tk.Listbox(
            list_frame,
            font=("Consolas", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            selectbackground=self.color_verde,
            selectforeground="white",
            borderwidth=0,
            highlightthickness=0,
            yscrollcommand=scrollbar.set
        )
        history_listbox.pack(side="left", fill="both", expand=True)
        scrollbar.config(command=history_listbox.yview)
        
        # Cargar historial
        session_history = self.config.get('session_history', [])
        if session_history:
            for session in reversed(session_history[-50:]):  # Últimas 50 sesiones
                try:
                    fecha = datetime.fromisoformat(session.get('date', ''))
                    tiempo = session.get('duration', 0)
                    horas = int(tiempo // 3600)
                    minutos = int((tiempo % 3600) // 60)
                    history_listbox.insert(tk.END, f"{fecha.strftime('%Y-%m-%d %H:%M')} - {horas}h {minutos}m")
                except:
                    pass
        else:
            history_listbox.insert(tk.END, "No hay historial de sesiones todavía.")
        
        tk.Button(
            history_window,
            text="Cerrar",
            font=("Segoe UI", 9),
            bg=self.color_entrada,
            fg=self.color_texto,
            activebackground=self.color_borde,
            relief="flat",
            cursor="hand2",
            command=history_window.destroy,
            padx=20,
            pady=5
        ).pack(pady=10)

def main():
    root = tk.Tk()
    app = MinecraftLauncherGUI(root)
    root.mainloop()

if __name__ == "__main__":
    main()
