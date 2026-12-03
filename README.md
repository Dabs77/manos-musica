# 🎶 Manos musicales

Toca música moviendo las manos frente a la cámara web. Funciona en el navegador, sin instalar nada: el hand tracking es de MediaPipe y todos los sonidos se sintetizan en vivo con Web Audio, sin archivos de audio.

**Pruébalo:** https://dabs77.github.io/manos-musica/

## Tres instrumentos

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
- **Teclas:** `1 2 3` cambian de modo, `Espacio` pone o quita el ritmo y `R` graba.

## Cómo funciona
- **[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)** da 21 puntos 3D por mano, hasta 2 manos.
- **Piano:** la flexión de cada dedo es la suma de los ángulos en el nudillo y en la articulación media, medidos con los puntos 3D. Para el pulgar se usa qué tan cerca queda su punta del nudillo del índice.
  - Una tecla suena cuando el dedo se dobla 38° más que su posición de reposo, y se suelta por debajo de 20°.
  - La posición de reposo se adapta sola, porque cada persona tiene la mano relajada distinta.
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
