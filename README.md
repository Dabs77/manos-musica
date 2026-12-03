# 🎶 Manos musicales

Toca música y canciones completas moviendo las manos frente a la cámara web. Funciona en el navegador, sin instalar nada: el hand tracking es de MediaPipe y todos los sonidos se sintetizan en vivo con Web Audio, sin archivos de audio.

**Pruébalo:** https://dabs77.github.io/manos-musica/

## Cuatro modos

### 🎸 Acordes y canciones
Toca canciones completas: **una mano elige el acorde con los dedos** y la guitarra rasguea.

| Gesto | ☝️ | ✌️ | 3 dedos | 4 dedos | 🖐 | 🤙 | ✊ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Acorde | 1 | 2 | 3 | 4 | 5 | 6 | silencio |

- El panel muestra qué acorde es cada número.
  - En una canción, los acordes se numeran en el orden en que aparecen; casi todas usan 3 o 4.
  - Tocando libre, en Do son 1 = Do, 2 = Fa, 3 = Sol, 4 = Lam, 5 = Rem y 6 = Mim: los más usados de la tonalidad, en orden de uso.
- **Rasgueo:**
  - 🔁 **Automático:** la guitarra rasguea sola al tempo, con el patrón ↓ ↓↑ ↑↓↑; tú solo cambias de acorde.
  - ↕️ **Con la otra mano:** mueve la mano derecha hacia abajo y hacia arriba como en una guitarra. La fuerza depende de la velocidad.
  - 🎯 **Al cambiar de acorde:** suena un rasgueo cada vez que cambias.
  - Con **Zurdo** se intercambian las manos.
- **Canciones**, con letra y acordes:
  - 🐢 **Práctica:** la canción espera a que sostengas el acorde que se pide y luego avanza.
  - 🎤 **Al ritmo:** como karaoke. Hay una cuenta regresiva, la letra avanza al tempo con batería y el bajo sigue tus acordes. Al final te dice qué porcentaje de los tiempos tocaste bien.
  - **Tono − / +** transpone la canción.
- **Cancionero incluido** (dominio público o tradicionales): *Estrellita, ¿dónde estás?*, *Cumpleaños feliz* (en 3/4, con ritmo de vals), *Los pollitos dicen*, *La cucaracha* y la melodía del *Himno de la alegría*. Además, para practicar progresiones: el Canon de Pachelbel, los 4 acordes del pop (I–V–vi–IV) y un blues de 12 compases.
- **✏️ Mi canción:** escribe o pega la canción que quieras con el formato `[Do]Letra que se canta [Sol]con cada acorde`. `[Sol:2]` indica que el acorde dura 2 tiempos. Acepta nombres en español (Do, Re, Mi…) o en inglés (C, D, E…), con `m`, `7`, `maj7`, `sus4`, `dim`, `#` y `b`.
- **Sonido:** guitarra acústica sintetizada con el algoritmo Karplus-Strong, con un voicing de 6 cuerdas como los acordes abiertos. También hay piano eléctrico, órgano, cuerdas, campanas y sintetizador.
- **Teclado:** `1–6` eligen el acorde, `0` silencia, `↓ ↑` rasguean y `Enter` empieza o detiene la canción.

### 🎻 Theremín
- **A los lados:** cambias la nota. La pantalla está dividida en franjas, una por nota de la escala, a lo largo de dos octavas.
- **Arriba o abajo:** controlas el volumen; más arriba suena más fuerte.
- 🤏 **Pellizcar:** añade vibrato.
- ✊ **Puño:** silencio.
- Con dos manos suenan dos voces a la vez.
- **Afinar** hace que la nota salte a la escala; si lo desactivas, el sonido se desliza libremente como en un theremín real.

### 🎹 Piano de dedos
- Cada dedo es una tecla y suena al **doblarlo**, como si tocaras un piano. Mientras lo mantienes doblado, la nota sigue sonando.
- La mano izquierda toca las 5 notas graves y la derecha las 5 agudas.
- Junto a cada dedo ves su nota y un anillo que muestra cuánto falta para que suene.
- La fuerza del golpe depende de qué tan rápido dobles el dedo.
- **Acordes:** cada dedo toca un acorde de la escala.
- También se toca con el teclado: `A S D F G H J K L Ñ`.

### 🥁 Batería
- 8 tambores en pantalla: platillo, hi-hat abierto y cerrado, tom alto y bajo, palmas, caja y bombo.
- Se tocan como con una baqueta: **baja la mano rápido y frénala sobre el tambor**. Suena donde la mano frena, así los tambores por los que solo pasas no suenan. La fuerza del golpe depende de la velocidad.
- También con clic o con el teclado: `Q W E R / A S D F`.

## Acompañamiento y extras
- **Ritmos:** Pop, Reggaetón (dembow), Cumbia, Rock y Metrónomo. Traen bajo que sigue una progresión de cuatro compases en el tono elegido: I–V–vi–IV en escalas mayores, i–VI–III–VII en menores.
- **Tono y escala:** pentatónica mayor o menor, mayor, menor, blues o cromática. Con la pentatónica nada suena mal.
- **Sonidos:** theremín, piano eléctrico (FM), sintetizador, campanas (FM), órgano y cuerdas, con reverberación y eco.
- **⏺ Grabar:** guarda un video con imagen y sonido de lo que tocas.
- **Teclas:** fuera del modo de acordes, `1–4` cambian de modo. `Espacio` pone o quita el ritmo y `R` graba.

## Cómo funciona
- **[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)** da 21 puntos 3D por mano, hasta 2 manos.
- **Piano:** la flexión de cada dedo es la suma de los ángulos en el nudillo y en la articulación media, medidos con los puntos 3D. Para el pulgar se usa qué tan cerca queda su punta del nudillo del índice.
  - Una tecla suena cuando el dedo se dobla 38° más que su posición de reposo, y se suelta por debajo de 20°.
  - La posición de reposo se adapta sola, porque cada persona tiene la mano relajada distinta.
- **Acordes:** cuenta los dedos estirados según su flexión 3D. El pulgar cuenta si se separa del índice, y 🤙 (pulgar y meñique) es el 6, como en el conteo con las manos de China. El acorde cambia cuando el gesto se mantiene 3 cuadros seguidos, para evitar parpadeos.
- **Rasgueo con la mano:** cuenta cuando la palma baja o sube a más de ~4,5 veces el tamaño de la mano por segundo, y cada dirección suena una vez por movimiento.
- **Batería:** la "baqueta" es el punto entre las puntas del índice y el medio. El golpe se detecta cuando una bajada rápida se frena.
- **Sonido:** todo se sintetiza con osciladores, FM, ruido filtrado, envolventes, compresor y una reverberación generada.

Todo corre en tu navegador; el video no sale de tu equipo.

## Correr localmente

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

La cámara requiere `localhost` o HTTPS.

## Pruebas

`test/e2e_inject.js` reemplaza la cámara por manos sintéticas y recorre los tres modos:

- Barrido del theremín: deben sonar las 11 notas de la escala.
- Dedos doblados uno a uno en el piano.
- Golpes a la caja y al bombo pasando por encima del hi-hat, que no debe sonar.
- El ritmo de reggaetón.

Cada evento queda en `window.__musicLog`.

`test/e2e_chords.js` prueba el modo de acordes:

- Los 6 gestos y el puño deben dar Do, Fa, Sol, Lam, Rem, Mim y silencio.
- El rasgueo con la otra mano debe alternar abajo y arriba.
- *Estrellita* debe completarse en Práctica (21 cambios de acorde).
- *Cumpleaños feliz* Al ritmo, siguiendo la letra, debe sacar 100%.

`test/audio_check.js` mide el nivel real de salida en el analizador después de rasguear con cada sonido (guitarra, piano, cuerdas y órgano), incluido el rasgueo automático. También verifica que los sonidos de guitarra no tengan muestras inválidas (`NaN`).
