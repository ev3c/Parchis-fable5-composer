# Parchís

Juego de parchís clásico español (tablero de 68 casillas) para jugar en el navegador. Hecho con HTML, CSS y JavaScript puro, sin dependencias.

## Cómo jugar

Abre `index.html` en el navegador (o sirve la carpeta con cualquier servidor estático).

1. Elige quién juega con cada color (humano, CPU o no juega). Hacen falta al menos 2 jugadores.
2. En tu turno, pulsa **Tirar dado** y haz clic en una de las fichas resaltadas para moverla.

## Reglas implementadas

- Se sale de casa con un **5** (obligatorio si es posible). Salidas: amarillo 5, verde 22, rojo 39, azul 56.
- Casillas **seguras** (círculo gris): 5, 12, 17, 22, 29, 34, 39, 46, 51, 56, 63, 68. En ellas no se come.
- **Comer** una ficha rival en casilla normal: la ficha vuelve a su casa y el jugador cuenta **20**.
- Llegar a la **meta** (se necesita tirada exacta): el jugador cuenta **10**.
- **Barreras**: dos fichas en la misma casilla bloquean el paso. Con un 6 es obligatorio abrir barrera propia si se puede.
- Con un **6** se repite tirada. Si no quedan fichas en casa, el 6 vale **7**.
- **Tres seises** seguidos: la última ficha movida vuelve a casa y se pierde el turno.
- Al sacar ficha, si la salida está llena de fichas rivales se come la última que llegó.

## Archivos

- `index.html` — estructura de la página
- `style.css` — diseño del tablero y la interfaz
- `game.js` — lógica del juego e IA de la CPU
