# Modelos, motores y material de terceros

Lo que Geeper usa, de dónde sale, su licencia y si permite uso comercial. Cada asset de un proyecto
guarda su licencia en `geeper.json` y en la tabla `Asset`; el QC avisa (sin bloquear) cuando una es
«desconocida» o «revisar». Revisado el 2026-11-18 (comparativa de modelos locales al final).

## Modelos

| Modelo | Para qué | Dónde corre | Origen | Licencia | ¿Comercial? |
|---|---|---|---|---|---|
| Z-Image-Turbo (bf16) | Imágenes de cada escena (vía MPT, `mpt-image-server`) | GPU, Docker | [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) | Apache 2.0 | Sí |
| RealVisXL V5 Lightning | Imágenes (alternativa de MPT, SDXL) | GPU, Docker | Civitai / Hugging Face (SG161222) | OpenRAIL++-M | Sí, con las restricciones de uso de OpenRAIL |
| Gemma 4 26B MoE (`gemma4:26b`, Q4_K_M) | Guion y palabras clave (vía MPT, `mpt-ollama`) | GPU 80 % / CPU 20 %, Docker | Google Gemma 4 (Ollama) | Apache 2.0 (verificado con `ollama show --license`) | Sí |
| Gemma 4 26B en llama.cpp (`gemma4-26b.gguf`, el mismo archivo de Ollama copiado con `llama traer-de-ollama gemma4:26b`) | Títulos, ganchos, texto de publicación, traducción y descripción de efectos de sonido (`src/lib/llm-local.ts`): primero llama.cpp, si falta o falla, Ollama | GPU+CPU (`--fit`), `llama-server` del estudio abierto y cerrado en cada pedido dentro del candado de GPU, puerto 8095, sin Docker | Google Gemma 4 | Apache 2.0 | Sí |
| Qwen3.8 27B (`qwen3.8-27b.gguf`, UD-Q4_K_XL de unsloth, copiado de `D:\IA\lmstudio-models`) | Agente de «Juegos», opción «Mejor resultado» (`src/lib/juegos.ts`, vía el puente de `juegos-puente.ts`) | GPU+CPU (`--fit`), `llama-server` abierto durante el trabajo con toda la tarjeta | [Qwen](https://huggingface.co/unsloth/Qwen3.8-27B-GGUF) | Apache 2.0 | Sí |
| Gemma 4 12B (`gemma4:12b`) | Guion: alternativa más rápida (~5 s frente a ~20 s) | GPU, Docker | Google Gemma 4 (Ollama) | Apache 2.0 | Sí |
| Kokoro-82M (voz `ef_dora`) | Voz (MPT `mpt-kokoro` y `hyperframes tts`) | CPU | [hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | Apache 2.0 (pesos); el fonemizador espeak-ng es GPLv3 y corre como proceso aparte | Sí |
| VoxCPM2 (2B, bf16) | Voces diseñadas desde una descripción y dichas clonando su muestra (`src/lib/voces.ts`, `py/voz_voxcpm.py`) | GPU, ~6 GB, venv `venvs/voxcpm` (torch 2.11 cu128, sin `torch.compile`) | [openbmb/VoxCPM2](https://huggingface.co/openbmb/VoxCPM2) | Apache 2.0 (código y pesos) | Sí |
| MOSS-SoundEffect v2.0 (1,3B DiT, bf16) | Efectos de sonido desde una descripción en inglés (`src/lib/efectos-sonido.ts`, `py/efecto_sonido.py`) | GPU, pico 15,95 GB con `gpu-solo`, venv `venvs/moss-sfx` (torch 2.9 cu128) | [OpenMOSS-Team/MOSS-SoundEffect-v2.0](https://huggingface.co/OpenMOSS-Team/MOSS-SoundEffect-v2.0) @ `e35df4d` | Apache 2.0 (código y pesos) | Sí |
| whisper `medium` (ggml) | Tiempos por palabra y probabilidad por palabra (whisper-cli directo, `src/lib/whisper.ts`; si falta, `hyperframes transcribe`), whisper.cpp sin CUDA | CPU | OpenAI Whisper / whisper.cpp | MIT | Sí |
| Silero VAD v5.1.2 (ggml, 885 KB) | Que whisper sólo decodifique donde hay voz (sin palabras inventadas sobre música o silencio) | CPU (whisper.cpp `--vad`) | [ggml-org/whisper-vad](https://huggingface.co/ggml-org/whisper-vad), tamaño y SHA-256 comprobados | MIT | Sí |
| Parakeet TDT 0.6B v3 (int8) | Transcripción rápida (6–12× whisper) para directos; instalado con `hyperframes models install parakeet` | CPU (sherpa-onnx) | [nvidia/parakeet-tdt-0.6b-v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) | CC-BY-4.0 | Sí, citando a NVIDIA |
| faster-whisper `large-v3` | Subtítulos internos de MPT (Geeper no los usa) | CPU, Docker | OpenAI Whisper / SYSTRAN | MIT | Sí |
| YuNet 2023mar (232 KB) | Dónde está la cara, para reencuadrar (`src/lib/caras.ts`) | CPU (OpenCV del venv `geeper-clips`) | [opencv_zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet), URL fijada a un commit y SHA-256 comprobado | MIT (pesos); entrenado con WIDER FACE, cuyos términos no cubre esa licencia | Sí (los pesos); detecta, no identifica |
| FastWan 2.2 TI2V-5B (LoRA de FastVideo) | «Animar esta escena», opción Rápido (3 pasos, vía Wan2GP) | GPU | [FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers) | Apache 2.0 (verificado en Hugging Face, 2026-11-20) | Sí |
| Wan 2.2 TI2V-5B | Plano generativo (M5, opcional) | GPU | [Wan-AI/Wan2.2-TI2V-5B-Diffusers](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers) | Apache 2.0 (verificado en la ficha descargada, ver ESTUDIO.md) | Sí |
| Z-Image Turbo 6B (vía Wan2GP, `z_image`) | Retratos de avatar desde una descripción (`src/lib/avatares.ts`), imagen nueva de una escena (`src/lib/imagen-escena.ts`) y la foto del sobre de las invitaciones (`src/lib/invitaciones/imagenes.ts`) | GPU (Wan2GP) | [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) | Apache 2.0 | Sí |
| QR Code Monster v2 (ControlNet SD 1.5) | QR con dibujo de las invitaciones (`src/lib/invitaciones/imagenes.ts`, en ComfyUI) | GPU (ComfyUI) | [monster-labs/control_v1p_sd15_qrcode_monster](https://huggingface.co/monster-labs/control_v1p_sd15_qrcode_monster) | OpenRAIL++ | Sí, con las restricciones de uso de la licencia |
| DreamShaper 8 (SD 1.5) | Base del QR con dibujo | GPU (ComfyUI) | [Lykon/DreamShaper](https://huggingface.co/Lykon/DreamShaper) | CreativeML OpenRAIL-M | Sí, con las restricciones de uso de la licencia |
| Qwen Image Edit Plus 2511 20B + Lightning 4 pasos (vía Wan2GP) | Avatar desde una foto y retoques que conservan la cara; retocar la imagen de una escena (`src/lib/imagen-escena.ts`) | GPU (Wan2GP) | [Qwen/Qwen-Image-Edit-2511](https://huggingface.co/Qwen/Qwen-Image-Edit-2511), [lightx2v/Qwen-Image-Edit-2511-Lightning](https://huggingface.co/lightx2v/Qwen-Image-Edit-2511-Lightning) | Apache 2.0 (ambos, verificado en Hugging Face 2026-11-21) | Sí |
| ACE-Step 1.5 Turbo 2B (vía Wan2GP, `ace_step_v1_5`) | Música instrumental a la medida del video (`src/lib/musica-ia.ts`) | GPU (Wan2GP); baja de 5 a 9 GB la primera vez | [ace-step/ACE-Step-1.5](https://github.com/ace-step/ACE-Step-1.5) | MIT (verificado en GitHub 2026-12-08) | Sí |
| InfiniteTalk (Wan 2.1 I2V 14B 480P) + lightx2v 4 pasos + wav2vec2 (vía Wan2GP) | Presentador: el avatar habla con la voz del video (`src/lib/presentador.ts`) | GPU (Wan2GP) | [MeiGen-AI/InfiniteTalk](https://huggingface.co/MeiGen-AI/InfiniteTalk), [Wan-AI/Wan2.1-I2V-14B-480P](https://huggingface.co/Wan-AI/Wan2.1-I2V-14B-480P), [lightx2v/…-StepDistill-CfgDistill-Lightx2v](https://huggingface.co/lightx2v/Wan2.1-I2V-14B-480P-StepDistill-CfgDistill-Lightx2v), [TencentGameMate/chinese-wav2vec2-base](https://huggingface.co/TencentGameMate/chinese-wav2vec2-base) | Apache 2.0 (wav2vec2: MIT), verificado 2026-11-21 | Sí |
| Wan2.2 Animate 14B + lightx2v 4 pasos (vía Wan2GP) | «Cambiar la persona» de una escena por un avatar (`src/lib/rehacer.ts`) | GPU (Wan2GP) | [Wan-AI/Wan2.2-Animate-14B](https://huggingface.co/Wan-AI/Wan2.2-Animate-14B) | Apache 2.0 (verificado 2026-11-21) | Sí |
| SAM 3.1 (vía Wan2GP, `preprocessing/sam3`) | Máscara de la persona para «Cambiar la persona» (`py/mascara_persona.py`) | GPU (Wan2GP) | [facebook/sam3.1](https://huggingface.co/facebook/sam3.1) | SAM License de Meta: uso comercial sin regalías; acompañar la licencia si se redistribuye | Sí |
| ReCamMaster 1.3B (Wan 2.1, vía Wan2GP) | «Mover la cámara» de una escena (`src/lib/rehacer.ts`) | GPU (Wan2GP) | [KlingTeam/ReCamMaster-Wan2.1](https://huggingface.co/KlingTeam/ReCamMaster-Wan2.1) | Apache 2.0 (código: MIT), verificado 2026-11-21 | Sí |
| Qwen-Image-2512 20B + Lightning 8 pasos (vía Wan2GP, `qwen_image_2512_20B`) | Imágenes de las escenas, opción «la más realista» (`src/lib/modelos-imagen.ts`, `src/lib/repintar.ts`) | GPU (Wan2GP); baja ~21 GB la primera vez | [Qwen/Qwen-Image-2512](https://huggingface.co/Qwen/Qwen-Image-2512) | Apache 2.0 (modelo y LoRA) | Sí |
| HiDream O1 Dev (vía Wan2GP, `hidream_o1_dev`) | Imágenes de las escenas, opción «mucho detalle» | GPU (Wan2GP); ~11 GB | [HiDream-ai](https://huggingface.co/HiDream-ai) | MIT | Sí |
| Z-Image Base 6B (vía Wan2GP, `z_image_base`) | Imágenes de las escenas, opción «más variada y artística» | GPU (Wan2GP); ~7 GB | [Tongyi-MAI/Z-Image](https://huggingface.co/Tongyi-MAI) | Apache 2.0 | Sí |
| FLUX.2 Klein 4B (vía Wan2GP, `flux2_klein_4b`) | Imágenes de las escenas, opción «rápida y limpia» | GPU (Wan2GP); ~8 GB | [black-forest-labs/FLUX.2-klein-4B](https://huggingface.co/black-forest-labs) | Apache 2.0 (sólo la 4B; la 9B y Dev no son comerciales) | Sí |
| ZONOS3 Mini (vía Wan2GP, `zonos3_mini`) | Voces de estudio con nombre (Ximena, Rodrigo…; `src/lib/voces-estudio.ts`) | GPU (Wan2GP) | [Zyphra/ZONOS3-Mini](https://huggingface.co/Zyphra) | Apache 2.0 | Sí |
| Chatterbox multilingüe (vía Wan2GP, `chatterbox`) | Decir el guion con una voz guardada, «más expresiva» | GPU (Wan2GP) | [ResembleAI/chatterbox](https://huggingface.co/ResembleAI/chatterbox) | MIT | Sí |
| Qwen3-TTS 1.7B Base (vía Wan2GP, `qwen3_tts_base`) | Decir el guion con una voz guardada, «más fiel a la muestra» | GPU (Wan2GP) | [Qwen/Qwen3-TTS-12Hz-1.7B-Base](https://huggingface.co/Qwen) | Apache 2.0 | Sí |
| Krea 2 Turbo (vía Wan2GP, `krea2_turbo`) | Imágenes de las escenas, «la de mejor estética» (`src/lib/modelos-imagen.ts`) | GPU (Wan2GP) | [krea-ai](https://huggingface.co/krea) | Licencia propia de Krea | Uso personal |
| FLUX 3 Klein 5.6B (vía Wan2GP, `flux3_klein`) | Imágenes de las escenas, «la más nueva» | GPU (Wan2GP) | [black-forest-labs](https://huggingface.co/black-forest-labs) | flux-kommunity (no comercial) | Uso personal |
| Qwen Image 2.1 Turbo DWD 7B (vía Wan2GP, `qwen_image_21_turbo_dwd_7B`, más rápida que la Turbo) | Imágenes de las escenas, escenas con muchas cosas | GPU (Wan2GP) | [Qwen](https://huggingface.co/Qwen) | qwen-research (no comercial) | Uso personal |
| FLUX.2 Klein 9B (vía Wan2GP, `flux2_klein_9b`) | Imágenes de las escenas, rápida con más calidad | GPU (Wan2GP) | [black-forest-labs](https://huggingface.co/black-forest-labs) | FLUX non-commercial | Uso personal |
| IndexTTS 2.5 (vía Wan2GP, `index_tts25`) | Decir el guion con una voz guardada, «la más natural» (sólo español e inglés; `src/lib/voces-estudio.ts`) | GPU (Wan2GP) | [IndexTeam](https://huggingface.co/IndexTeam) | Licencia propia de bilibili | Uso personal |
| Fish Audio Drama 3 (vía Wan2GP, `fish_drama3`) | Decir el guion con una voz guardada, «la más actuada» | GPU (Wan2GP; expertos en CPU) | [fishaudio](https://huggingface.co/fishaudio) | Licencia de investigación (no comercial) | Uso personal |
| OmniVoice (vía Wan2GP, `omnivoice`) | Decir el guion con una voz guardada, «clara y pareja» | GPU (Wan2GP) | OmniVoice | Sin revisar | Uso personal |
| MOSS-TTS v1.5 8B (vía Wan2GP, `moss_tts_v1_5`) | Decir el guion con una voz guardada, «tranquila, para narrar» | GPU (Wan2GP) | [OpenMOSS](https://huggingface.co/OpenMOSS-Team) | Apache 2.0 | Sí |
| LTX-2.5 22B destilado NVFP4 (vía Wan2GP, `ltx2_25_22B_distilled_nvfp4`) | «Animar esta escena», opción de hasta 10 s (`src/lib/wan2gp.ts`, id `ltx2`) | GPU (Wan2GP, 4 bits de la RTX 50) | [Lightricks](https://huggingface.co/Lightricks) | LTX-2 Community License (condicionada a ingresos) | Uso personal |
| LongCat Avatar 1.6 (vía Wan2GP, `longcat_avatar_v1_6`) | Presentador, calidad «Más natural» (`src/lib/presentador.ts`) | GPU (Wan2GP) | [meituan-longcat](https://huggingface.co/meituan-longcat) | MIT | Sí |
| Z-Image NitroFusion2 (vía Wan2GP, `z_image_nitrofusion2`) | Imágenes de las escenas, «la más rápida» (2 pasos; `src/lib/modelos-imagen.ts`) | GPU (Wan2GP) | [DeepBeepMeep/Z-Image](https://huggingface.co/DeepBeepMeep/Z-Image) | Apache-2.0 (Z-Image); NitroFusion2 sin revisar | Uso personal |
| Ideogram 4.6 Dev (vía Wan2GP, `ideogram4_6`) | Imágenes de las escenas, «diseño gráfico e ilustración», buena con letras | GPU (Wan2GP) | [DeepBeepMeep/Ideogram4](https://huggingface.co/DeepBeepMeep/Ideogram4) | Licencia propia de Ideogram | Uso personal |
| Vidu S3 Avatar Mini NVFP4 (vía Wan2GP, `vidu_s3_avatar_mini_nvfp4`) | Presentador, «Alta definición 1080p» (`src/lib/presentador.ts`) | GPU (Wan2GP, RTX 50) | [DeepBeepMeep/Vidu-S3](https://huggingface.co/DeepBeepMeep/Vidu-S3) | Licencia propia de ShengShu | Uso personal |
| Vidu S3 Editing Mini NVFP4 (vía Wan2GP, `vidu_s3_editing_mini_nvfp4`) | «Rehacer la toma» → «Cambiar con palabras» (`src/lib/rehacer.ts`) | GPU (Wan2GP, RTX 50) | [DeepBeepMeep/Vidu-S3](https://huggingface.co/DeepBeepMeep/Vidu-S3) | Licencia propia de ShengShu | Uso personal |
| MAGI-2 114B NVFP4 (vía Wan2GP, `magi2`) | «Animar esta escena», video con sonido; visible pero bloqueado si el equipo tiene menos de 96 GB de RAM | GPU + RAM (Wan2GP) | [DeepBeepMeep/Magi_2](https://huggingface.co/DeepBeepMeep/Magi_2) | Apache-2.0 | Sí |
| SageGP 1.0.6 (Sage Attention 2.2 para RTX 50) | Atención rápida en el venv de Wan2GP (`src/lib/atencion.ts`) | GPU | [deepbeepmeep/SageGP](https://github.com/deepbeepmeep/SageGP) | Apache-2.0 | Sí |
| FLUX 3 Image Klein por internet (API de NVIDIA, `nube:flux3-klein`) | Imágenes de las escenas sin usar la tarjeta (`src/lib/nvidia-visual.ts`) | Internet (build.nvidia.com, prueba gratis) | [black-forest-labs/flux-3-image-klein](https://build.nvidia.com/black-forest-labs/flux-3-image-klein) | FLUX Kommunity License + términos de prueba de la API de NVIDIA | Uso personal |
| MiniMax H3 (Reshoot, Openjutsu) | Sólo experimental, sin integrar | — | [Comfy-Org/MiniMax-H3](https://huggingface.co/Comfy-Org/MiniMax-H3) | **revisar**: MiniMax H3 Community License | Por revisar |

## Motores y bibliotecas

| Pieza | Licencia | Cómo la usa Geeper |
|---|---|---|
| MoneyPrinterTurbo `main` @ `c2353548` (imagen del 2026-11-07, no la 1.3.10; fijada por digest en `docker-compose.local.yml`, TER-05) | MIT | API HTTP en `127.0.0.1:8080` |
| Hyperframes 0.9.27 (fijado) | Apache 2.0 | CLI (`npx hyperframes@0.9.27`), telemetría apagada |
| GSAP 3.15 | Licencia estándar de GSAP (sin costo, también comercial) | Lo carga la composición de Hyperframes |
| ffmpeg 6.1 (Ubuntu) | LGPL/GPL según build | Binario aparte (`~/.local/bin/ffmpeg`) |
| OpenMontage | AGPLv3 | Sólo M5, como proceso aparte por CLI; Geeper no importa su código |
| ComfyUI 0.46.0 (opcional; se instala con un clic desde Workflows, commit fijado) | GPL-3.0 | Proceso aparte (`main.py`, API HTTP en 127.0.0.1); su editor se usa en un Chrome sin ventana para convertir workflows. No viaja dentro del instalador de Geeper. Cada workflow baja sus modelos con la licencia de cada uno (revisarla en su ficha) |
| Wan2GP (opcional; se instala con un clic desde Sistema, en el commit fijado) | WanGP Community License 2.0: uso gratis también en empresa y venta de lo generado (citando a WanGP); prohíbe venderlo, embeberlo en un producto pago u ofrecerlo como servicio | Proceso aparte (`wgp.py --process`) para «Animar esta escena» (`src/lib/wan2gp.ts`); se descarga de su repo al instalarlo, no viaja dentro del instalador de Geeper. Los pesos (Wan 2.2 TI2V-5B e I2V-A14B: Apache 2.0; LTX-2.3: licencia de Lightricks, «revisar») tienen la suya |
| OpenGame (opcional; «Preparar Juegos» lo instala en `<herramientas>/opengame`, commit `c9bea37`, v0.6.0) | Apache 2.0 (fork de qwen-code) | Proceso aparte (`node dist/cli.js`, sin ventana) en «Juegos». Trae `@imgly/background-removal-node` (licencia propia de IMG.LY, AGPL para uso abierto): queda dentro de OpenGame, Geeper no lo importa. Los juegos que hace usan Phaser 3.90 (MIT) |
| symusic 0.5.8 | MIT | Pasa a WAV la música de los juegos (venv `opengame-audio`); banco de sonidos MuseScore General (MIT) que baja la primera vez |
| Next.js, React, Prisma, Zod, better-sqlite3 | MIT / Apache 2.0 | Dependencias de la app |

## Material

| Material | Licencia | Nota |
|---|---|---|
| Música de `MoneyPrinterTurbo/resource/songs` | **Desconocida** | El README de MPT dice que viene de videos de YouTube («si infringe, bórrala»). La plantilla «GTA VI Shorts» la usa para no cambiar el canal; el QC avisa en cada render. Ver `docs/DECISIONES.md`. |
| Tipografías del editor de plantillas: Archivo Black, Anton, Bebas Neue, Oswald, Montserrat, Inter, Poppins, Outfit, Rubik, Barlow, DM Sans, Work Sans, Space Grotesk, Nunito, Lato, Roboto, Raleway, Playfair Display, Merriweather | SIL Open Font License 1.1 (las 19: comprobado en `ofl/<familia>/METADATA.pb` de [google/fonts](https://github.com/google/fonts), 2026-11-23) | Vienen dentro de Geeper en `public/fuentes/<familia>/` (woff2 de fonts.gstatic.com, subconjuntos latin y latin-ext; 3,7 MB), cada carpeta con su `OFL.txt`. El render y «En vivo» las usan sin internet (`src/lib/fuentes-letra.ts`, REN-10). Una familia que no esté ahí la sigue bajando Hyperframes de Google Fonts. La OFL permite usarlas y redistribuirlas, también en productos comerciales, siempre que viajen con su licencia y no se vendan solas |
| Clips subidos por la persona | «propia» | La persona responde por ellos |

**Nada de material de Rockstar** (logos, personajes, capturas, música) en ninguna plantilla.

## Comparativa de modelos locales (2026-11-18)

Criterio: el mejor resultado que corre en la RTX 5080 (16 GB), US$0 y con licencia comercial.
Pruebas y scripts en `~/dev/video-tools/pruebas/modelos-2026-11/`.

| Etapa | Elegido | Frente a | Medido |
|---|---|---|---|
| Guion | **gemma4:26b** | gemma4:12b | Mismo prompt que MPT, 5 temas. Evaluación a ciegas (Claude y Nemotron Ultra por separado): 26b gana 4–1; el 12b inventó un «faro de la isla de Somme» y escribe frases largas para TTS. 26b: 10–25 s por guion; 12b: ~5 s. El servidor de imágenes descarga Ollama antes de pintar (`unload_ollama`), así que caben en turnos. |
| Tiempos por palabra | **whisper medium** (sin cambio) | Parakeet v3, whisper large-v3 | Error al arrancar cada palabra tras un silencio real (mediana): medium 15–43 ms, Parakeet ~82 ms, large-v3 113–137 ms. large-v3-turbo no está en Hyperframes 0.9.27. Parakeet queda para los directos por velocidad (2–6 s frente a 25–32 s). |
| Imágenes | Z-Image-Turbo (sin cambio por ahora) | FLUX.2 klein 4B (Apache 2.0) | Pendiente la comparación lado a lado: la GPU quedó sin CUDA en WSL tras la actualización del driver 621.24. |
| Voz | Kokoro `ef_dora` por defecto; **VoxCPM2** para voces diseñadas (la persona elige escuchando) | Qwen3-TTS 1.7B VoiceDesign, VoxCPM2 | Medido el 2026-11-20 con el mismo párrafo (248 car.), en scratch: whisper entiende las 6 tomas (WER 0–2,3 %). Generar: Kokoro ~5 s en CPU; Qwen3 29–64 s (RTF 1,7–3,0, 4,9 GB, habla lento: 11,7 car./s); VoxCPM2 ~11 s (RTF 0,75, 6 GB, 48 kHz, habla rápido: 17–18 car./s, se baja con `atempo`). A ciegas con Nemotron Omni: Qwen3 narradora 9/10, Kokoro narrador 8, VoxCPM2 6–7, Kokoro `ef_dora` 4 (juez inconsistente: por eso decide el oído de la persona). VoxCPM2 gana para Geeper porque diseña **y** clona con un solo modelo: la voz se diseña una vez y cada frase se dice clonando esa muestra (misma voz, similitud 9/10). Pocket TTS (CPU) queda pendiente: sus pesos piden aceptar términos en Hugging Face. Descartados: XTTS-v2 (CPML), Fish Audio S2 (investigación), Magpie («other»), OmniVoice (pesos CC-BY-NC). |
| Video | Wan 2.2 TI2V-5B | LTX-2 | Medido el 2026-11-09 (ver ESTUDIO.md): techo práctico 576×1024. LTX-2 tiene licencia condicionada a ingresos. |
