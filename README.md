# Incremental Adventures — simulador headless

Motor experimental para simular una partida de Incremental Adventures con Node.js 24 sin navegador.

## Requisitos

- Node.js 24 (también probado con Node.js 22).
- Código fuente del juego: `gniller-min.js`, `lodash.min.js`, `break_eternity.min.js` y `aes.js`, extraídos de `ia-source.tar.gz` en el directorio `incremental-adventures/`.
- Archivo `save.txt` con el estado de la partida. **No se incluye en el repositorio**.

## Uso

```bash
# Desde la raíz de este repositorio:
UI=0 SAVE=0 STEP=1000 node simulator/ia-native-active.js incremental-adventures save.txt 1
```

La última serie de argumentos indica los puntos de medición en horas simuladas, por ejemplo `1 24 48 168` (ejecutar este último comando podría tardar bastante). Para una prueba rápida:

```bash
UI=0 SAVE=0 STEP=1000 node simulator/ia-native-active.js incremental-adventures save.txt 0.001
```

El programa imprime líneas `BENCH` con horas simuladas, tiempo real y un resumen del estado.

## Verificación

```bash
node --test tests/smoke.test.js
```

El test requiere que exista un `save.txt` local. El flujo de CI solo comprueba sintaxis y carga del script porque no incluye archivos de partidas privadas ni el código fuente del juego.

## Precauciones

- La simulación es **experimental**. No hemos verificado todavía que todo el estado reproduzca fielmente el juego original a lo largo de varios días.
- `STEP=1000` conserva los indicadores probados para una simulación de una hora, pero no garantiza equivalencia universal.
- `FAST`, `UI` y `SAVE` son interruptores de comparación de rendimiento, no garantías de equivalencia de estados.
- El motor usa el código del juego suministrado por separado: consulta la licencia original antes de redistribuirlo.
- No hagas `git add save.txt`: está excluido mediante `.gitignore`.


## Optimización: cadenas estáticas precalculadas

El juego original está ofuscado. El preprocesador sustituye aproximadamente 10.000 llamadas de decodificación con argumentos constantes por literales JavaScript **sin alterar el archivo original**. Genera un archivo local que no se incorpora al repositorio.

```bash
node tools/predecode.js incremental-adventures
UI=0 SAVE=0 STEP=1000 LITERALS=1 node simulator/ia-native-active.js incremental-adventures save.txt 1
```

Para comparar con el código original:

```bash
UI=0 SAVE=0 STEP=1000 LITERALS=0 node simulator/ia-native-active.js incremental-adventures save.txt 1
```

En una ejecución de una hora, el entorno de desarrollo pasó de 9,25 s a 6,28 s (aprox. 32 % menos tiempo) con idéntico resumen de estado. Esta optimización está condicionada a la versión concreta del código fuente, y el test local compara los estados con ambas opciones.
