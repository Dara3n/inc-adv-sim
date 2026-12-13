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


## Perfilado de CPU con V8

El benchmark de referencia es `STEP=1000 LITERALS=1 UI=0 SAVE=0`. Para obtener un perfil local sin imprimir un archivo minificado entero:

```bash
mkdir -p profiles
UI=0 SAVE=0 STEP=1000 LITERALS=1 \
  node --cpu-prof --cpu-prof-dir=profiles \
  simulator/ia-native-active.js incremental-adventures save.txt 1 \
  > benchmark-profile.log 2>&1
node tools/profile-report.js profiles/*.cpuprofile
```

El informe agrega las muestras por función y archivo. El porcentaje representa **self CPU**, no el coste inclusivo; es un muestreo estadístico, no un contador exacto de nanosegundos.

Resultados de referencia (perfil local de 30 minutos): `Decimal.pow10` 8,9 %, multiplicación 7,7 %, constructor Decimal 5,7 %, GC 5,6 %, normalización 5,5 %, cálculos `getAvailablePrestigePoints` 4,1 %. El perfil cambia con la fase de la partida; es preferible generar otro en el equipo que ejecutará la búsqueda.

## Experimento con el tamaño del paso

`STEP=1500` y `STEP=2000` reducen moderadamente el tiempo de ejecución. **No son completamente equivalentes** a `STEP=1000`: a las seis horas, por ejemplo, `STEP=1500` presenta pequeñas diferencias numéricas. Son modos candidatos para búsqueda aproximada, no para validar estrategias finales. `STEP=5000` ya introduce diferencias apreciables, por lo que no lo recomendamos. Mantén `STEP=1000` como referencia.


## Comparación repetible de variantes experimentales de Decimal

Un perfil de una hora en Node 24 mostró que el constructor/minificador `h` representa ~15,4 % de las muestras propias; `h.mul` ~9,8 % y `h.fromValue_noAlloc` ~6,3 %. Esto no significa que el 15,4 % de la ejecución pueda eliminarse modificando el constructor: muchos costes son inherentes a la aritmética.

El modo `FAST=2` cambia únicamente el orden de las comprobaciones de tipos del constructor, pero **no está validado como mejora de velocidad**. En dos pares de pruebas locales de una hora, los tiempos fueron 6,25 s/7,16 s para la referencia y 7,16 s/7,17 s para la variante. Las diferencias no permiten afirmar que sea más rápida; se mantiene desactivada.

Para repetir las pruebas, desde la raíz del proyecto y con `gniller-literals.js` generado:

```bash
HOURS=0.5 REPEATS=3 node tools/compare-decimal.js
```

El script ejecuta A/B de forma alterna, informa la mediana de tiempo real y verifica que los resúmenes de estado coincidan. No es una prueba de equivalencia de todo el savefile. El modo de referencia sigue siendo `FAST=1` (por defecto).


## Validación criptográfica del estado completo

La comparación de AP y Prestige Layers es insuficiente: dos motores pueden coincidir en estos indicadores y diferir en otras partes de la partida. Activar `HASH=1` añade el SHA-256 de `JSON.stringify(a0_0x4acd01)` a cada medición:

```bash
UI=0 SAVE=0 STEP=1000 LITERALS=0 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 0.5
UI=0 SAVE=0 STEP=1000 LITERALS=1 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 0.5
```

Ambas ejecuciones deben dar el mismo `stateSHA256` para el mismo punto temporal. El hash **no** incluye estado fuera de `a0_0x4acd01`, como variables globales temporales o el estado oculto del generador aleatorio, por lo que tampoco demuestra equivalencia universal. Para benchmarks de velocidad deja `HASH` sin configurar (el hash añade tiempo de serialización al punto de medición).

### Experimentos descartados

- Sustituir `new Decimal(x)` por `Decimal.fromValue_noAlloc(x)` produjo estados SHA-256 idénticos a los 30 minutos y a las 3 horas, pero no aceleró de forma reproducible la prueba más larga.
- Memorizar `getPrestigePointsFromStatUpgrades` por identidad de `Decimal` acertó en muchos valores repetidos, pero la búsqueda y la invalidación consumieron casi todo el ahorro de potencias; no se activa por defecto.


## Optimización validada: invariante del bucle de Prestige Layers

Dentro de `getAvailablePrestigePoints`, dos operaciones por Prestige Layer vuelven a calcular `new Decimal(1.25).pow(x)`, aunque `x` es constante durante toda la invocación. El transformador `tools/hoist-prestige.js` calcula ese valor una sola vez por invocación y reutiliza el resultado. Es una transformación de **expresiones invariantes del bucle**; el generador verifica que el código original coincida exactamente con la versión analizada antes de modificarlo.

Tras generar los literales, crea la versión modificada:

```bash
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node --test tests/smoke.test.js
```

Para comparar en tu equipo:

```bash
UI=0 SAVE=0 STEP=1000 LITERALS=1 HASH=1 node simulator/ia-native-active.js incremental-adventures save.txt 1
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 HASH=1 node simulator/ia-native-active.js incremental-adventures save.txt 1
```

En dos pares de pruebas locales de una hora (Node 22, `STEP=1000`), la referencia tardó 6,67–6,74 s frente a 5,70–5,83 s con `HOIST=1`. Los SHA-256 del estado completo coincidieron en ambos pares. **No se ha comprobado todavía la equivalencia durante días de progreso**. La opción queda desactivada por defecto.

Para pruebas de velocidad elimina `HASH=1`: serializar el estado completo puede afectar a las cifras, aunque no suele hacerlo significativamente en simulaciones largas.


## Optimización experimental: caché intratick de puntos de prestigio

`getAvailablePrestigePoints` se invoca varias veces en el mismo instante virtual. Con `CACHE_PRESTIGE=1`, el simulador memoriza **únicamente el último resultado**, mediante una clave que incluye el instante, argumento, nivel y número de Prestige Layers. No conserva resultados entre instantes virtuales distintos.

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 CACHE_PRESTIGE=1 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 1
```

Para comparar automáticamente rendimiento y hash completo:

```bash
HOURS=0.5 REPEATS=3 node tools/compare-cache.js
```

**Referencia local (Node 22, desde el mismo savefile):** 6 horas simuladas, 32,97 s sin caché frente a 26,91 s con caché (**18,4 % de ahorro**); hashes SHA-256 de `a0_0x4acd01` idénticos. También coincidieron durante tres horas (18,81 s frente a 14,80 s). La prueba de 30 minutos está incorporada en `tests/smoke.test.js`.

**Limitación:** la clave no incluye todos los campos mutables de la partida. Aunque los hashes coinciden en los ensayos realizados, no podemos garantizar que todas las combinaciones de automatizaciones y compras sean equivalentes. Por eso sigue siendo opcional y debe desactivarse al hacer validaciones finales de estrategias.


## Caché experimental de Ascension Points: side effects y reloj interno

`getAvailableAscensionPoints()` **no es una función pura**. Además de devolver AP, actualiza `finishedAscensionRecovery`, el registro de estadísticas con `a0_0xe80cf6`, varias variables globales temporales y elementos de interfaz. Concretamente, actualiza `stats[7]` (incluyendo otras seis estadísticas mediante efectos indirectos), `stats[23]` y `stats[25]`. El registro de estadísticas también puede reiniciar contadores relacionados.

**Hallazgo crítico:** `virtualNow` es un reloj externo de alimentación, no el reloj interno del motor. El juego ejecuta subpasos y puede cambiar `tickClock` varias veces sin cambiar `virtualNow`. Memorizar AP solo por `virtualNow` produce estados distintos en simulaciones largas; el fallo apareció entre las horas 5,4 y 5,6 de la partida de referencia, alterando incluso la ascensión de AL2 (`53.692` frente a `53.418` AP reclamados). No es meramente una diferencia en estadísticas.

La opción `CACHE_ASCENSION=1` utiliza `tickClock`, número de capas, nivel, recuperación y resumen de las capas de ascensión como clave. En un acierto de caché, **reproduce las llamadas de actualización estadística** de la ejecución original, sin recalcular la aritmética. Esta versión ha conservado el SHA-256 completo durante seis horas, reduciendo el tiempo de ~32,50 s a ~27,81 s (ensayo local). Sigue siendo experimental: la clave no cubre todos los campos que podrían afectar a los AP en otras configuraciones.

Para generar los motores y ejecutar las comprobaciones:

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node --test tests/smoke.test.js

# Comparar 6 horas con hash completo:
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 CACHE_PRESTIGE=0 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 CACHE_PRESTIGE=0 CACHE_ASCENSION=1 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6
```

Para investigar divergencias de cualquier variante:

```bash
mkdir -p state-dumps
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DUMP_STATE=state-dumps/reference.state.json \
  node simulator/ia-native-active.js incremental-adventures save.txt 0.1
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 CACHE_ASCENSION=1 DUMP_STATE=state-dumps/candidate.state.json \
  node simulator/ia-native-active.js incremental-adventures save.txt 0.1
node tools/diff-state.js state-dumps/reference.state.json state-dumps/candidate.state.json
```

La herramienta `diff-state.js` permite `--ignore-telemetry` para dejar de comparar **solo** `stats` y `combatLog`. Esa comparación sirve para investigar, no para demostrar equivalencia: las diferencias en estadísticas podrían influir en otras decisiones del motor, y el SHA-256 serializado tampoco incluye variables globales ni estado del DOM.

Mantén `CACHE_ASCENSION=0` para decisiones definitivas hasta validar más periodos y configuraciones.


## Tabla de denominadores por Prestige Layer (DENOM=1)

La función `getAvailablePrestigePoints` calcula repetidamente para cada Prestige Layer un denominador de la forma `a0_0x46929f(layer).pow(2).pow(1.25 ** x)`. Es caro y no cambia con los Prestige Points ganados, sino con la capa y modificadores específicos de ascensión.

El transformador `tools/prestige-denominators.js` crea un archivo `gniller-denom.js` (sin modificar el original) que memoriza estos denominadores por índice de capa. Invalida toda la tabla cuando cambia alguno de los dos modificadores de ascensión que intervienen. El transformador rechaza versiones del juego con una fórmula distinta a la analizada.

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node --test tests/smoke.test.js

# Comparar 6 horas usando hashes completos:
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DENOM=0 CACHE_PRESTIGE=0 CACHE_ASCENSION=0 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DENOM=1 CACHE_PRESTIGE=0 CACHE_ASCENSION=0 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6
```

**Medición local con las dos cachés anteriores desactivadas:** 1 hora: 6,29 s → 5,25 s (-16,6 %). A las 6 horas: 32,93 s → 28,78 s (-12,6 %). El SHA-256 completo coincidió en 30 minutos, 1 hora, 3 horas y 6 horas, incluso con ascensiones durante el periodo. `DENOM=1` sigue siendo experimental hasta verificarlo en otras partidas y en combinación con las cachés.

Esta es una **forma limitada de procesamiento por bloques de capas**: evitamos repetir matemáticas que dependen solo de la capa. No se agrupan todavía ganancias de Prestige Points en múltiples pasos temporales.

## Experimentos aproximados

Para evaluar una variante aproximada es conveniente registrar divergencias **en puntos intermedios**, no solo al final. Dos simulaciones pueden coincidir tras varias horas y diferir en sus trayectorias de ascensión, o viceversa. Conviene registrar AP, cantidad ya reclamada por capa, Prestige Layers, hitos y SHA-256. El error relativo en AP por sí solo no representa el riesgo de tomar una decisión distinta al cruzar el umbral de una compra.


## Comparar trayectorias de simulación aproximada

`tools/compare-trajectories.js` ejecuta desde el mismo savefile dos motores (por defecto `STEP=1000` y `STEP=2000`) con checkpoints periódicos idénticos y muestra:

- Primer checkpoint en el que cambia el SHA-256 completo.
- Primer checkpoint en el que cambia el número de Prestige Layers o los AP reclamados.
- Máxima diferencia relativa de AP por checkpoint.
- Coincidencia de hashes y capa de ascensión afectada.

```bash
HOURS=6 CHECKPOINT=0.25 STEP_A=1000 STEP_B=2000 \
  LITERALS=1 HOIST=1 DENOM=1 CACHE_PRESTIGE=0 CACHE_ASCENSION=0 \
  node tools/compare-trajectories.js
```

El programa está diseñado para comparar **errores observados**, no garantizar una cota teórica de error. Una divergencia puede aparecer antes que el primer checkpoint divergente. Los propios checkpoints consultan los AP, lo que en el motor original tiene efectos secundarios: compara trayectorias con **idénticos checkpoints** y evita extrapolar automáticamente las conclusiones a una ejecución continua sin esas consultas. En números extremadamente grandes, el cálculo de diferencias relativas puede no ser representable como `Number` y aparecer como `n/a`; no se considera igualdad por ese motivo.


## Tabla de exponentes por Prestige Layer (SCALE=1)

Una segunda fórmula dentro de `getAvailablePrestigePoints` calcula repetidamente el mismo exponente corrector por capa:

```js
let scale = base.pow(a0_0x46929f(layer).sqrt());
if (scale.cmp(0.8)>0) scale = new Decimal(0.8);
scale = scale.pow(hoistPow);
```

El resultado **depende de la capa y de tres modificadores de ascensión**; no depende del volumen de Prestige Points acumulados. `tools/prestige-scales.js` crea `gniller-scale.js` a partir de `gniller-denom.js`, conservando las ramas y la aritmética original. La caché se invalida si cambian los modificadores. `SCALE=1` selecciona la versión generada; implica que ya hemos generado `LITERALS`, `HOIST` y `DENOM`.

En pruebas locales de una y seis horas desde la partida de referencia, `DENOM=1` necesitó 5,53 s y 29,25 s; `SCALE=1` necesitó **4,75 s y 25,44 s**, respectivamente. Los hashes completos coincidieron en ambos casos. Son medidas orientativas en el entorno de desarrollo y la optimización es todavía experimental.

Para probarla en tu equipo (todos los comandos en un solo bloque):

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node --test tests/smoke.test.js

# Referencia con tabla de denominadores
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DENOM=1 SCALE=0 \
CACHE_PRESTIGE=0 CACHE_ASCENSION=0 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6

# También tabla de exponentes; los hashes deberían coincidir
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DENOM=1 SCALE=1 \
CACHE_PRESTIGE=0 CACHE_ASCENSION=0 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6

# Tercera variante: combinar ambas tablas y las dos cachés de consultas
UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DENOM=1 SCALE=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 HASH=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6
```

**Precaución:** en la última variante no se ha confirmado todavía la equivalencia del estado completo después de seis horas; es una prueba de integración, no una optimización exacta demostrada en todas las configuraciones.


## Modo headless sin formateo de números (RENDER=0)

Una parte significativa del tiempo de ejecución se consume en `renderNumber`, que convierte grandes `Decimal` en cadenas para mensajes HTML y `combatLog`. Cuando no hay interfaz, podemos desactivar únicamente ese formateo con `RENDER=0`. **Esto no conserva el savefile completo**: los mensajes del `combatLog` dejan de incluir algunas cantidades. No es apropiado si quieres leer o exportar el registro de combate.

La variable `HASH_CORE=1` añade `coreSHA256`, el hash SHA-256 de `a0_0x4acd01` **excluyendo solo `combatLog`**, sin descartar estadísticas ni ningún otro campo. `HASH=1` sigue midiendo el estado completo. Para comparar diferencias campo a campo usa `node tools/diff-state.js <A.json> <B.json> --ignore-combat-log` (solo ignora el registro, NO las estadísticas).

**Resultados locales con ambas cachés y las dos tablas activas:** seis horas: 17,86 s → **14,34 s** (~19,7 % menos). Doce horas: 34,58 s → **31,45 s** (~9,1 % menos). En ambas pruebas el único campo raíz diferente fue `combatLog`: todos los demás campos persistentes coincidieron. Esto apoya su uso para optimización de estrategias, pero no es una prueba de equivalencia universal.

Comandos completos:

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node --test tests/smoke.test.js

UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DENOM=1 SCALE=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 RENDER=1 HASH=1 HASH_CORE=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6

UI=0 SAVE=0 STEP=1000 LITERALS=1 HOIST=1 DENOM=1 SCALE=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 RENDER=0 HASH=1 HASH_CORE=1 \
  node simulator/ia-native-active.js incremental-adventures save.txt 6
```

Es esperable que `stateSHA256` sea distinto entre ambos comandos. **Lo que exigimos es igualdad de `coreSHA256` y de los AP, las capas y las estadísticas.** Si estos valores divergen, no consideres `RENDER=0` válido para ese escenario. Al medir rendimiento, desactiva ambos hashes para evitar incluir su coste de serialización.


## Dos nuevas optimizaciones experimentales (BONUS_REUSE y CACHE_ASCENSION_FAST)

### Reutilizar la bonificación ya calculada en la capa anterior

`tools/prestige-bonus-reuse.js` parte de `gniller-scale.js` y genera `gniller-reuse-bonus.js`. En el recorrido de `getAvailablePrestigePoints`, la bonificación de estadísticas compradas para la capa actual se utiliza también como bonificación de la capa anterior en la siguiente iteración. Así evitamos recorrer y sumar por segunda vez las mismas mejoras. La transformación está protegida por comprobaciones del código fuente original.

### No convertir los Decimal a cadenas para consultar la caché de ascensión

`CACHE_ASCENSION_FAST=1` sustituye la clave textual (con varias llamadas a `Decimal.toString()`) de `CACHE_ASCENSION=1` por comparaciones de `sign`, `layer` y `mag`. Almacena **copias de esos componentes numéricos** al crear la caché; no depende de la identidad de objetos que podrían mutarse. Mantiene la reproducción de las actualizaciones estadísticas.

Ambas variantes conservaron los hashes completos durante seis horas simuladas desde la partida de referencia en las pruebas locales aisladas. Los tiempos variaron según el ruido de CPU, pero las mejoras observadas fueron modestas: la reutilización de bonificaciones redujo el coste de ~3–5 % y la clave numérica de ascensión mostró ~5–8 % de reducción. No se garantiza que los beneficios se sumen, y no se ha validado el comportamiento para otras partidas.

**Bloque completo para comparar las tres variantes de forma reproducible en tu equipo:**

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node --test tests/smoke.test.js

# Compara referencia, reutilización de bonificaciones y ambas mejoras juntas.
# La herramienta obliga a que los SHA-256 completos sean idénticos.
HOURS=6 REPEATS=2 node tools/compare-next.js | tee benchmark-next.log
```

El benchmark utiliza `STEP=1000`, `RENDER=0`, `SCALE=1`, `CACHE_PRESTIGE=1` y `CACHE_ASCENSION=1` en los tres casos. Así **solo cambian las dos optimizaciones bajo ensayo**. El resultado `SUMMARY` incluye la mediana, aceleración y hash comprobado. El benchmark interrumpe con código 2 si se encuentra una diferencia en el estado completo serializado.

Mantén `BONUS_REUSE=0` y `CACHE_ASCENSION_FAST=0` si necesitas la referencia anterior mientras no se hayan completado las pruebas de integración prolongadas.


## Multiplicación especializada de Decimal (FAST_MUL=1)

Un perfil del simulador con todas las optimizaciones previas activadas identifica `Decimal.prototype.mul` como el principal punto caliente (~11,6 % de las muestras propias). `tools/fast-decimal-mul.js` genera `break_eternity-fastmul.min.js` a partir de la biblioteca original, **sin sobrescribirla**.

Se han añadido rutas rápidas para operandos `Decimal` con componentes finitos y combinaciones frecuentes de `layer`: (0,0), (2,0), (0,2), (1,0) y (0,1). Los casos restantes mantienen la implementación original. Se preservan las construcciones matemáticas de `break_eternity` (incluida la normalización del resultado), y el generador falla explícitamente si la implementación original no coincide con la versión analizada.

Pruebas locales con el savefile de referencia: dos pares A/B de 3 horas conservaron el SHA-256 completo y ahorraron alrededor del 4 % del tiempo. En cinco pares de 1 hora, las medianas fueron 2,732 s (referencia) y **2,654 s** (versión especializada), ~2,9 % menos; hubo variación entre repeticiones. En una comparación de seis horas, la mejora fue solo de ~0,7 %. **Es una variante experimental, no una aceleración garantizada**. Necesita validación en otros estados, particularmente con `Decimal` de capas y signos extremos.

Bloque completo para regenerar y verificar en tu ordenador:

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/fast-decimal-mul.js incremental-adventures
node --test tests/smoke.test.js

# A/B alterno, con todas las demás optimizaciones activadas
# y comparación obligatoria del SHA-256 completo:
HOURS=1 REPEATS=5 node tools/compare-fast-mul.js | tee benchmark-fast-mul.log

# Validación adicional más larga:
HOURS=6 REPEATS=2 node tools/compare-fast-mul.js | tee benchmark-fast-mul-6h.log
```

Deja `FAST_MUL=0` (valor predeterminado) para usar la biblioteca original. Usa `FAST_MUL=1` solo cuando el transformador haya generado el archivo y la comprobación de hashes coincida; no afecta al `STEP=1000`.


## Optimización algorítmica headless: eliminar progreso visual de Prestige (SKIP_PRESTIGE_UI=1)

La función `getAvailablePrestigePoints` calcula en cada iteración datos de presentación como porcentaje de progreso, progreso hacia la siguiente capa y texto de estado, incluso cuando `UI=0`. La actualización visual está mezclada con una llamada a `getAvailableAscensionPoints` que **sí tiene efectos mecánicos y estadísticos**. `tools/remove-prestige-ui.js` separa ambas responsabilidades: omite cálculos solo visuales y **conserva la llamada a ascensión**.

El motor generado `gniller-no-prestige-ui.js` parte de `gniller-reuse-bonus.js` y solo toma el atajo cuando ya existe un array de Prestige Layers; de lo contrario utiliza el código original. Además, el simulador rechaza `SKIP_PRESTIGE_UI=1` si `UI` no es exactamente `0`.

Resultados de desarrollo desde la partida de referencia: comparaciones alternas de 1 hora con mediana de **3,124 s → 2,650 s** (mejora ~15 %, tres ejecuciones por variante). En una pareja de 6 horas: ~14,01 s → ~12,73 s (~9 %). Durante una pareja de 3 horas el ruido de CPU impidió confirmar mejora, por lo que las cifras deben verificarse en el hardware final. **Los hashes completos coincidieron en todos los ensayos realizados.** El estado fuera de la partida serializada sigue siendo un límite de la comprobación.

Todos los comandos para comparar en tu equipo:

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node --test tests/smoke.test.js

# FAST_MUL=0 intencionadamente: en tu equipo fue más lento.
HOURS=6 REPEATS=2 node tools/compare-prestige-ui.js | tee benchmark-prestige-ui.log
```

La comparación exige coincidencia del `stateSHA256` completo con `RENDER=0` en ambos motores. `SKIP_PRESTIGE_UI=1` queda desactivado por defecto.

### ¿Se puede saltar tiempo entre eventos?

Una instrumentación local de la partida de referencia con `STEP=1000` mostró, en 21.600 pasos de seis horas, cambios en las mejoras de las capas en **15.617 pasos**; la longitud máxima de un intervalo observado sin cambios fue de **5 segundos**. El número de capas cambió en 14.749 pasos. Son muestras de los estados **al final de cada paso**, no un historial completo de todos los acontecimientos internos; por ello no pueden demostrar que un salto de cinco segundos sea seguro. Esto apunta a que un avance temporal por bloques necesitaría predecir compras y reinicios, no simplemente aprovechar períodos largos de estado constante.

La alternativa de alto potencial es estudiar la propagación entre capas como una **recurrencia triangular por evento**, manteniendo exacto el procesamiento de compras y reinicios. Solo después tendría sentido intentar resolver bloques de eventos matemáticamente.


## Investigación hacia ×10.000: batching de acontecimientos

El prototipo `tools/prestige-batch-prototype.js` contrasta la generación pasiva secuencial con una fórmula cerrada por bloques. Se verificaron 315 configuraciones con enteros exactos; con `break_eternity` aparecieron pequeñas divergencias numéricas en 86/420 comparaciones, y la fórmula directa solo resultó más rápida para bloques suficientemente largos (~128 acontecimientos con 64 capas en el microbenchmark).

`tools/probe-passive-stability.js` genera una variante instrumental de la partida real, seleccionada con `EVENT_PROFILE=1`. Desde la partida de referencia, durante seis horas se observaron 873 acontecimientos pasivos y ninguna pareja consecutiva con la misma firma de mejoras/capas; 203 transiciones cambiaron el número de capas y las otras 669 cambiaron la firma manteniendo el número de capas. **No se ha incorporado batching aproximado al simulador principal.**

Todos los resultados, las hipótesis matemáticas, los límites de precisión y los comandos están en [docs/prestige-batching.md](docs/prestige-batching.md). Para ejecutar solo las pruebas matemáticas sin la partida local: `node tools/prestige-batch-prototype.js --integer-only`.


## Investigación ×10.000: instrumentación de compras automáticas

`tools/probe-auto-purchases.js` genera `gniller-buy-probe.js` a partir de `gniller-no-prestige-ui.js`. Inserta contadores en los dos puntos de asignación de mejoras de prestigio y en la rama de desbloqueo. Con `BUY_PROFILE=1` aparece el campo `buyProfile` en los resultados `BENCH`, que incluye `autoCalls`, `unlockAttempts`, `singleBuys`, `splitBuys`, las 12 capas que más compras realizan y el número total de capas con compras. Los contadores son diagnósticos; su ejecución modifica únicamente globals temporales, no la partida guardada.

En el savefile de referencia durante una hora a `STEP=1000`: 5.538 llamadas al automatizador, 2.406 entradas en la rama de desbloqueo, 141.840 compras individuales, cero compras divididas y 106 capas que compraron alguna mejora. Esto equivale a **25,61 asignaciones de mejoras por llamada**. El estado serializado final (SHA-256) coincidió al comparar el motor con y sin instrumentación en las pruebas locales. Consulta [docs/autobuy-research.md](docs/autobuy-research.md) para el análisis y las líneas de investigación.

**Todos los comandos juntos** (el perfil añade sobrecoste; no usar para medir aceleración):

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node tools/probe-auto-purchases.js incremental-adventures
node --test tests/smoke.test.js

UI=0 SAVE=0 RENDER=0 STEP=1000 \
LITERALS=1 HOIST=1 DENOM=1 SCALE=1 \
BONUS_REUSE=1 SKIP_PRESTIGE_UI=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 \
CACHE_ASCENSION_FAST=1 FAST_MUL=0 \
BUY_PROFILE=1 HASH=1 \
node simulator/ia-native-active.js incremental-adventures save.txt 1 \
| tee benchmark-buys.log
```

**Hallazgo negativo:** con el motor de referencia, usar `STEP=5000` o `STEP=10000` desde el mismo savefile no proporcionó un salto importante de velocidad en una prueba de 0,1 horas: ~0,74 s con `STEP=1000` frente a ~0,62 s con pasos grandes. Los pasos grandes cambiaron además el número de capas de 67 a 65 y los AP finales. Por tanto, aumentar el tamaño del paso no debe confundirse con un batching algorítmico fiable.


## Perfil de representaciones Decimal y ruta directa de compras

Con `MATH_PROFILE=1`, el simulador registra un histograma de `Decimal.layer` y de rangos de magnitudes para dos funciones de compras: `getStatUpgradesFromPrestigePoints` (inversa `x^0.4`) y `getPrestigePointsFromStatUpgrades` (coste `x^2.5`). El resultado aparece como `mathProfile` en cada línea `BENCH`. Esta instrumentación es **solo diagnóstica**, añade sobrecoste y debe mantener el mismo `stateSHA256`.

En seis minutos del save de referencia se observaron 14.886 llamadas a la inversa: 880 con `layer=0`, 3.062 con `layer=1` y **10.944 con `layer=2`**. Para valores positivos normalizados de capa 2 con `mag >= 16`, la inversa se puede calcular directamente sobre la magnitud, preservando los componentes de `Decimal` en las entradas reales observadas.

El transformador `tools/fast-stat-inverse.js` genera `gniller-fast-inverse.js` a partir de `gniller-no-prestige-ui.js`. Activar `FAST_INVERSE=1` utiliza la versión especializada. La biblioteca y el motor originales quedan intactos, el resto de los valores usan la fórmula original y hay un test diferencial que comprueba positivos, negativos, valores diminutos, magnitudes extremas y 10.000 casos aleatorios. **Es experimental:** no está demostrada una mejora sostenida en todos los entornos ni equivalencia universal a lo largo de todas las partidas.

Para probar desde la raíz del proyecto (todos los comandos en un solo bloque):

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node tools/fast-stat-inverse.js incremental-adventures
node tools/probe-auto-purchases.js incremental-adventures
node tools/check-fast-inverse.js incremental-adventures
node --test tests/smoke.test.js

# A/B de referencia contra compra con inversa directa.
# Exige hashes completos idénticos y desactiva FAST_MUL.
HOURS=1 REPEATS=3 node tools/compare-fast-inverse.js \
| tee benchmark-fast-inverse.log

# Opcional: histogramas de entrada, con overhead diagnóstico.
UI=0 SAVE=0 RENDER=0 STEP=1000 \
LITERALS=1 HOIST=1 DENOM=1 SCALE=1 \
BONUS_REUSE=1 SKIP_PRESTIGE_UI=1 \
CACHE_PRESTIGE=1 CACHE_ASCENSION=1 \
CACHE_ASCENSION_FAST=1 FAST_MUL=0 \
MATH_PROFILE=1 HASH=1 \
node simulator/ia-native-active.js incremental-adventures save.txt 0.1 \
| tee benchmark-math-profile.log
```

El ensayo de 2 horas con el original predecodificado encontró hashes idénticos y tiempos de aproximadamente 13,91 s (referencia) y 12,75 s (inversa directa) en un par local; hay ruido y el resultado **no se extrapola** al motor completo sin un A/B independiente.


## Comprador automático: nuevos experimentos ×10.000

Los resultados y cautelas de las últimas investigaciones están en [docs/buyer-hotspots.md](docs/buyer-hotspots.md).

- `NO_PANEL=1` (requiere `UI=0`): omite construir el panel visual de multiplicadores y el HTML del registro. **No** omite ni altera el `combatLog` persistido, a diferencia de `RENDER=0`.
- `BUYER_MEMO=1` (requiere `SKIP_PRESTIGE_UI=1` y `UI=0`): evalúa de forma diferida, una vez por llamada al comprador, la configuración de modo de compra y el desbloqueo del reto 17; genera `gniller-buyer-memo.js` usando `tools/memoize-buyer-config.js`.
- `FAST_COST_LAYER2=1`: aplica una fórmula directa para el coste `floor(x^2.5)` de mejoras cuando `x` es un `Decimal` de capa 2 positiva con magnitud ≥16. Mantiene el código original para el resto. Está disponible con cualquier variante del motor y se valida con `tools/check-cost-layer2.js`.

Las tres opciones están **desactivadas por defecto**. En pruebas locales con la fuente decodificada, las variantes conservaron el SHA-256 completo durante intervalos de hasta 30 minutos; las ganancias de rendimiento aún no están confirmadas en el motor combinado de seis horas del usuario. Hay herramientas A/B que exigen coincidencia del hash completo y alternan el orden de las pruebas.

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node tools/memoize-buyer-config.js incremental-adventures
node tools/check-cost-layer2.js incremental-adventures
node --test tests/smoke.test.js

HOURS=6 REPEATS=2 node tools/compare-no-panel.js | tee benchmark-no-panel.log
HOURS=6 REPEATS=2 node tools/compare-buyer-memo.js | tee benchmark-buyer-memo.log
HOURS=6 REPEATS=2 node tools/compare-cost-layer2.js | tee benchmark-cost-layer2.log
```

**Hallazgo negativo:** una caché por valor para `getPrestigePointsFromStatUpgrades` reutilizó 141.990 resultados positivos y solo necesitó calcular 1.366 valores nuevos en seis minutos, pero no redujo consistentemente el tiempo total de simulación. No se incorpora al motor por defecto.


## Buyer-kernel optimization chain (research toward ×10,000)

The generic auto-buyer recalculates the `floor(stat^2.5)` cost of the
**same old stat** up to six times and the **same target stat** up to
three times during a successful purchase. Eliminating the repeated
cost computations within that transaction gives the best recent
measured improvement on the local reference save.

Optional transforms, each generated from the preceding source:

| Runtime flag | Generated source | What it changes |
| --- | --- | --- |
| `BUYER_MEMO=1` | `gniller-buyer-memo.js` | Lazy per-invocation options/mode queries |
| `BUY_COST_HOIST=1` | `gniller-buyer-cost-hoist.js` | Reuse old and new stat costs inside a purchase |
| `BUY_BUDGET_HOIST=1` | `gniller-buyer-budget-hoist.js` | Also reuse the effective budget for that purchase |
| `TABLE_KEYS_ONCE=1` | `gniller-buyer-budget-keys.js` | Also build denominator/scale cache version keys once per full Prestige calculation |

The source-selector flags choose the **most advanced** generated file
when several are set. Therefore `TABLE_KEYS_ONCE=1` implies that
the generated engine contains the earlier buyer optimizations, even
if the earlier runtime flags are not enabled. The generator scripts
fail if the relevant source structure differs from the version tested.

In an alternating two-repetition local benchmark of **six hours**,
`BUY_COST_HOIST=1` reduced median elapsed time **18.849 s →
16.049 s (14.9%)** versus the buyer-memo reference, with identical
complete-save SHA-256 at the end. Additional budget and key hoists
also matched the hash at six hours in local trials, with substantial
runtime noise; their additive performance benefit requires independent
user-hardware measurements. No variant is enabled by default.

**All commands together:**

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node tools/memoize-buyer-config.js incremental-adventures
node tools/hoist-buyer-costs.js incremental-adventures
node tools/hoist-buyer-budget.js incremental-adventures
node tools/hoist-prestige-table-keys.js incremental-adventures

# Regressions include complete-save SHA256 checks when local fixtures exist.
node --test tests/smoke.test.js

# Compare buyer-memo, cost-only, and cost+budget+keys.
# Alternating A/B/C sequence; full save hashes checked at
# 0h, 0.5h, 1h, 3h, 6h, not only at the end.
HOURS=6 REPEATS=2 node tools/compare-buyer-kernel.js \
  | tee benchmark-buyer-kernel.log
```

As a benchmark of final throughput, run the production simulator
without `HASH=1` or the V8 CPU profiler (both add some overhead).
The original `STEP=1000` remains unchanged and is the reference.

[Hotspot profile and architectural next steps](docs/x10k-profile.md).


## Buyer-wave profiling and longer regression

A buyer invocation often changes many Prestige Layers. The new
`BUY_WAVE_PROFILE=1` mode (requires `UI=0`) records snapshots of
balances, stat slots and layer counts before/after each **root**
auto-buyer invocation, including nested buyer calls. It also counts
calls to the original prestige/reset entry points.

In the local reference save during six minutes:
307 root buyer calls, 245 changing the layer count, 148 affecting
**50 or more layer rows**, and 107 rows touched in the largest wave.
The profiler preserved the complete save hash at six minutes.
Its snapshots are diagnostic and expensive; **never use this flag for
throughput benchmarks**. See [docs/buyer-waves.md](docs/buyer-waves.md).

A separate long-run comparison between `gniller-buyer-memo.js` and
the fully transformed `gniller-buyer-budget-keys.js`, using the same
engine setup and checkpoints, produced **identical full save SHA-256**
at 0, 3, 6 and 12 simulated hours. The corresponding wall times
were 14.08 s vs 12.06 s at 3 h, 26.44 s vs 22.00 s at 6 h,
and 49.91 s vs 45.03 s at 12 h. These are **single runs**,
not confidence intervals; user hardware and other saves must still
be tested.

The CPU profile, transformation chains and their limitations are
documented in [docs/x10k-profile.md](docs/x10k-profile.md).


## Differential oracle at every auto-buyer wave (×10,000 research)

The opt-in `BUY_TRACE_PATH` diagnostic captures the complete serialized-save
SHA-256 **after every root `a0_0x1ee8cf` call**, including all nested buyer
calls. This is stronger than comparing only at hour boundaries, where
divergent trajectories can briefly reconverge after resets.

`tools/compare-buyer-wave-traces.js` starts two independent engines from
the same save, compares event times/arguments/hashes, and shows the **first
divergent wave**, including a field-level state diff. It has two modes:

- `BUY_VARIANT=cost`: previous buyer versus old/new cost hoisting.
- `BUY_VARIANT=full`: previous buyer versus cost+budget+table keys.

The tool is **not a speed benchmark**. JSON serialization and synchronous
file writes at every buyer event make both variants slower. With
`KEEP_TRACE=1`, trace files will contain the complete private save
state; never publish them.

After generating all the sources through `hoist-prestige-table-keys.js`:

```bash
HOURS=0.1 BUY_VARIANT=cost node tools/compare-buyer-wave-traces.js
HOURS=0.1 BUY_VARIANT=full node tools/compare-buyer-wave-traces.js
HOURS=1 TRACE_MAX=10000 BUY_VARIANT=full \
  node tools/compare-buyer-wave-traces.js
```

See [docs/buyer-event-oracle.md](docs/buyer-event-oracle.md) for all
flags, coverage limitations and how to use this as a reference oracle
when implementing a new batch or native purchase kernel.


## Lower-layer reset arithmetic hoisting (RESET_SEED_HOIST=1)

The original `prestige` and `a0_0x2e6ede` reset routines can calculate
the **same upper-layer starting balance** and the costs of five purchased
stats for *each lower layer*. The experimental
`tools/hoist-reset-seeds.js` transform computes that balance once
per reset, then **clones** the resulting Decimal into each affected
lower row, preserving independent object identities and the original
ordering of resets, timestamps and other assignments.

This reduces repeated mathematics in a many-layer transition, not the
number of required layer assignments. It is not a time-skipping engine.

Local alternating six-hour trials (3 per variant) reproduced the
**complete save SHA-256** and gave medians of **19.865 s reference versus
18.217 s with the reset-seed transform** (8.3% less), although individual
runs varied considerably. An independent half-hour differential trace
matched **all 1,543 successive root-buyer save hashes**. These are
fixture-specific experimental results; the flag remains off by default.

After creating `gniller-buyer-budget-keys.js`, generate the new
source and validate it with:

```bash
node tools/hoist-reset-seeds.js incremental-adventures
node --test tests/smoke.test.js

HOURS=6 REPEATS=2 node tools/compare-reset-seeds.js \
  | tee benchmark-reset-seeds.log

HOURS=0.5 BUY_VARIANT=reset TRACE_MAX=10000 \
  node tools/compare-buyer-wave-traces.js \
  | tee benchmark-reset-wave-hashes.log
```

See [docs/reset-seed-hoist.md](docs/reset-seed-hoist.md) for precise
algorithmic assumptions and validation limits.


## Direct V8 backend (DIRECT_CONTEXT=1): major exact-state speedup candidate

The headless simulator can now run the original game engine in Node's
**main V8 global context**, rather than a separate `vm` context.
This avoids cross-context overhead while using the **same JavaScript
game source, the same event sequence, the same Decimal library and the
same STEP=1000**. It is an execution-mode optimization, *not*
an approximate engine.

The flag `DIRECT_CONTEXT=1` is **disabled by default** for safety.
It exposes Node's global process environment to the game scripts:
**enable only for trusted source code**. Use a new Node process for
each independent simulation. Do not execute arbitrary third-party or
unverified save-provided scripts in direct mode.

On the local test fixture, the one-hour median over three alternating
runs improved **4.400 s → 3.150 s** (28.4% less). A six-hour pair
was 20.822 s → 12.370 s (40.6% less), with identical SHA-256 at
3 and 6 hours. A twelve-hour direct run produced the same hash as
a previous separate-context twelve-hour run. The user's CPU may
behave differently; run the public simulator A/B below before
accepting the performance claim.

`tools/compare-context.js` starts each variant in a **fresh process**
and validates the full save-state hashes at 0, 0.5, 1, 3 and 6 hours.
It alternates execution order, reports medians and fails fast on
any divergence.

**Complete command block:**

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node tools/memoize-buyer-config.js incremental-adventures
node tools/hoist-buyer-costs.js incremental-adventures
node tools/hoist-buyer-budget.js incremental-adventures
node tools/hoist-prestige-table-keys.js incremental-adventures
node tools/hoist-reset-seeds.js incremental-adventures

# Requires a local save.txt plus the game source assets.
node --test tests/smoke.test.js

# Full save hashes must match at every intermediate checkpoint.
HOURS=6 REPEATS=3 node tools/compare-context.js \
  | tee benchmark-direct-context.log
```

[Design details, tests and trust boundary](docs/direct-context.md).


## Typed-array reset microkernel research

`tools/reset-soa-prototype.js` compares reset operations on ordinary
arrays of `Decimal` objects against a structure-of-arrays
(`Float64Array` fields for `sign`, `layer`, `mag`, stat slots and
timestamps). It checks exact numeric component equality at intermediate
checkpoints and measures both implementations in alternating order.

**This is an isolated subsystem benchmark, not an integrated game
optimization.** With 10,000 synthetic reset waves, the local prototype
ran ×1.36 to ×2.20 faster for 64–256 layers. The prototype does not
simulate purchases, combat, Ascension or the rest of the game; it
cannot be used to claim a higher overall simulation acceleration.

```bash
LAYERS=128 WAVES=10000 node tools/reset-soa-prototype.js incremental-adventures
```

[Research results and integration prerequisites](docs/reset-soa-prototype.md).


## Buyer-wave prefix structure: six-hour discovery for ×10,000

A six-hour diagnostic of the local reference save (`STEP=1000`,
same exact-save hash as the baseline) observed **18,262 root auto-buyer
invocations**. 15,729 changed at least one layer balance or purchased
stat; **15,618 of these were contiguous intervals (99.29%)** and
**15,297 were prefixes starting at layer zero (97.25%)**.

This is strong evidence for an eventual **prefix-oriented, whole-wave
transition kernel**. However, the measurements describe net changes at
the end of a buyer call, not the order of its internal operations.

The normal `BUY_WAVE_PROFILE=1` diagnostic now includes
`contiguousRoots`, `prefixRoots` and `scatteredRoots`, along with
its existing reset and affected-layer counters. The separate
`tools/inspect-buyer-corpus.js` collects complete pre/post root-buyer
save snapshots in a **temporary private file** and prints an aggregate
summary; the trace is deleted automatically unless `KEEP_TRACE=1`.
Avoid sharing or committing retained private traces.

A synthetic **lazy segment-tree prefix-reset prototype** was also
tested against eager typed-array writes. It reproduced identical
numeric states at intermediate checkpoints but was **slower**, even
with one point update per reset at 128 layers. Consequently, the
promising next backend is a compact **eager structure-of-arrays whole-wave
kernel**, not generic lazy range tags.

[Detailed six-hour measurements, prototype results and limitations](docs/buyer-prefix-waves.md).

After regenerating source files through `hoist-reset-seeds.js`, all
commands can be run together:

```bash
node --test tests/smoke.test.js

# Buyer-wave before/after corpus; only aggregated results are printed.
HOURS=0.1 TRACE_MAX=1000 node tools/inspect-buyer-corpus.js

# Tests whether lazy prefix resets outperform eager typed-array writes.
LAYERS=128 WAVES=10000 TOUCHES=1,8,32,64 \
  node tools/prefix-reset-prototype.js

# Independent direct-vs-vm backend speed check on your CPU.
# Full-save SHA256 at 0, 0.5, 1, 3 and 6 hours.
HOURS=6 REPEATS=2 node tools/compare-context.js
```

For realistic throughput, use the normal six-hour benchmark without
diagnostic tracing or CPU profiling. There is no need to run twelve-hour
tests unless an intermediate or six-hour equivalence check fails.


## Auto-buyer multibuy old-cost reuse (MULTIBUY_OLD_COST=1)

The current exact buyer-cost optimization still recomputes
`getPrestigePointsFromStatUpgrades(oldStat)` inside
`getMultiBuyTarget`. The new guarded source transform
`tools/reuse-multibuy-old-cost.js` passes the **already computed**
`_hoistOldCost` to that helper as an optional third parameter,
while preserving the original logic for other callers.

The option `MULTIBUY_OLD_COST=1` selects
`gniller-multibuy-cost-reuse.js` generated from
`gniller-reset-seed-hoist.js`. It remains **off by default**.

In a local read-only 6-minute trace, `getMultiBuyTarget` was called
20,375 times: **20,371 with mode 0**, and four with mode 15.
A specialized mode-0 branch was also tested, but did not consistently
improve speed and was not published. The narrower old-cost reuse
preserved the complete-save hash for up to two hours on the local
decoded-source fixture; **its additional benefit on the full
optimized engine is not yet demonstrated**.

For the comparison, from the project root (with your trusted local
game source and private save):

```bash
git pull
node tools/predecode.js incremental-adventures
node tools/hoist-prestige.js incremental-adventures
node tools/prestige-denominators.js incremental-adventures
node tools/prestige-scales.js incremental-adventures
node tools/prestige-bonus-reuse.js incremental-adventures
node tools/remove-prestige-ui.js incremental-adventures
node tools/memoize-buyer-config.js incremental-adventures
node tools/hoist-buyer-costs.js incremental-adventures
node tools/hoist-buyer-budget.js incremental-adventures
node tools/hoist-prestige-table-keys.js incremental-adventures
node tools/hoist-reset-seeds.js incremental-adventures
node tools/reuse-multibuy-old-cost.js incremental-adventures

node --test tests/smoke.test.js

# Full save-state hashes at 0, 0.5, 1, 3 and 6 simulated hours.
HOURS=6 REPEATS=2 node tools/compare-multibuy-old-cost.js \
  | tee benchmark-multibuy-cost.log

# Read-only histogram, NOT a speed benchmark.
UI=0 SAVE=0 RENDER=0 STEP=1000 \
LITERALS=1 HOIST=1 DENOM=1 SCALE=1 BONUS_REUSE=1 \
SKIP_PRESTIGE_UI=1 CACHE_PRESTIGE=1 CACHE_ASCENSION=1 \
CACHE_ASCENSION_FAST=1 BUYER_MEMO=1 RESET_SEED_HOIST=1 \
NO_PANEL=1 MULTIBUY_PROFILE=1 HASH=1 \
node simulator/ia-native-active.js \
  incremental-adventures save.txt 0.1
```

[Research details and exactness limitations](docs/multibuy-cost-reuse.md).


## Skip the headless statistics panel (`NO_STATS_PANEL=1`)

`a0_0x2e88f3` builds and refreshes the game's visual statistics panel
(including potentially expensive numeric formatting) even when the
simulator has `UI=0`. The new optional `NO_STATS_PANEL=1` disables
**only** this UI routine after game initialization and leaves the
actual saved statistics, purchases, Prestige, Ascension and combat
logic unchanged. It is rejected when `UI` is not `0`.
It can be combined with `NO_PANEL=1` and `DIRECT_CONTEXT=1`.

In a local A/B using the same decoded game source, the complete
serialized save SHA-256 matched after **both 0.5 h and 2 h**.
The median reduction was approximately **11.4% at 0.5 h** and
**5.0% at 2 h**, with two alternated runs per version. These
are *not* full-optimization results. Test on the user's actual CPU
before claiming an increased total acceleration.

After generating all the normal game transforms through
`hoist-reset-seeds.js`, execute:

```bash
node --test tests/smoke.test.js

# Full save SHA256 at 0, 0.5, 1, 3 and 6 h.
# Defaults to the fastest DIRECT_CONTEXT=1, with all prior
# confirmed optimized engine flags enabled.
HOURS=6 REPEATS=3 node tools/compare-no-stats-panel.js \
  | tee benchmark-no-stats-panel.log
```

[Audit, local measurements and limitations](docs/headless-stats-panel.md).


## Decide which optional optimizations actually help on your CPU

`tools/compare-headless-candidates.js` runs an alternating **four-way
A/B comparison**, with each variant in a fresh Node process, the same
6-hour simulation and the same exact, trusted game source:

| Case | `NO_STATS_PANEL` | `MULTIBUY_OLD_COST` |
| --- | ---: | ---: |
| `reference` | 0 | 0 |
| `no-stats-panel` | 1 | 0 |
| `multibuy-cost-reuse` | 0 | 1 |
| `combined` | 1 | 1 |

All established source transformations, Prestige/Ascension caches and
`STEP=1000` remain enabled. The script selects `DIRECT_CONTEXT=1`
by default (use `DIRECT_CONTEXT=0` to test without main-global
execution). It **rejects any full-save SHA-256 difference** at
0, 0.5, 1, 3 or 6 simulated hours. The order reverses in each
repetition to reduce JIT/thermal/order biases.

The stats-panel shortcut preserved six-hour hashes in a local
decoded-source trial but was **2.4% slower** in that A/B pair,
despite shorter-window improvements; it must not be assumed to
accelerate the fully optimized direct-context engine. Likewise, the
multibuy old-cost reuse is an exactness candidate but does not yet
have a reproduced six-hour performance gain in the user's setup.

After generating all source variants through
`reuse-multibuy-old-cost.js`:

```bash
node --test tests/smoke.test.js

HOURS=6 REPEATS=2 node tools/compare-headless-candidates.js \
  | tee benchmark-headless-candidates.log
```

**Only enable a candidate by default if its measured median is
meaningfully and reproducibly below reference.** No twelve-hour
tests are necessary at this stage; the user has asked to limit
longest normal A/B windows to six simulated hours.
