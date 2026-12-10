# Reto Beyond the Browser

**Desarrollo de aplicaciones móviles y multiplataforma con autonomía offline**

Universidad Estatal Península de Santa Elena · Facultad de Sistemas y Telecomunicaciones · Aplicaciones Distribuidas

Este archivo reúne las 14 secciones del enunciado a partir de las 11 capturas compartidas. Sirve como referencia de requisitos, pruebas y entregables para retomar el desarrollo. La temática, el alcance funcional, el diseño y la tecnología de la solución quedan por definir.

## 01. Declarativa de la actividad

Cada equipo debe **diseñar, desarrollar, compilar y distribuir una aplicación móvil funcional** con tecnología moderna de desarrollo móvil o multiplataforma. La actividad extiende el trabajo con sistemas distribuidos más allá de los servicios remotos y las interfaces de navegador, considerando distintos dispositivos, plataformas y condiciones de conectividad.

La app debe comunicarse con servicios remotos, consumir información real, persistir datos en el dispositivo y conservar funcionalidades útiles tanto al perder Internet como durante una caída temporal del servidor. El equipo puede definir el propósito, el alcance, el diseño y la tecnología dentro de los requisitos del reto. Puede reutilizar servicios, APIs y componentes de actividades anteriores, crear servicios nuevos o combinar ambos enfoques.

## 02. Objetivos de aprendizaje

1. Explorar tecnologías modernas de desarrollo móvil y multiplataforma.
2. Construir aplicaciones que se ejecuten de manera independiente del entorno de desarrollo.
3. Integrar clientes móviles con servicios remotos mediante contratos de comunicación.
4. Implementar mecanismos de persistencia y gestión local de la información.
5. Diseñar aplicaciones capaces de operar ante fallos parciales de comunicación.
6. Aplicar principios de resiliencia, interoperabilidad, seguridad y separación de responsabilidades.
7. Comprender el proceso de compilación, empaquetado, distribución e instalación de aplicaciones.
8. Explorar la reutilización de código entre plataformas.

## 03. Tecnologías permitidas

Cada equipo elige una de las siguientes rutas según sus intereses, conocimientos y capacidades de aprendizaje.

| Ruta | Lenguaje o tecnologías | Alcance y condiciones |
| --- | --- | --- |
| A · Flutter | Dart | Desarrollo móvil, web y de escritorio desde una base de código compartida. |
| B · React Native | JavaScript o TypeScript | Desarrollo móvil con React Native. Se admite Expo como herramienta de desarrollo y compilación. |
| C · Capacitor / Ionic | HTML, CSS, JavaScript o TypeScript | Frontend con Angular, React, Vue, Svelte u otro compatible. Los recursos de la aplicación se empaquetan localmente. |
| D · PWA | Stack web de libre elección | Aplicación web progresiva con Service Worker, almacenamiento persistente y mecanismos offline. Debe incluir una APK mediante una estrategia compatible de empaquetado. |

- Varios equipos pueden elegir la misma tecnología. Basta con un framework para implementar la aplicación.
- **Compilar para Android es obligatorio** en cualquiera de las cuatro rutas.
- La distribución para iOS, escritorio y otras plataformas es opcional. Publicar en tiendas oficiales también es opcional.

## 04. Requisitos funcionales obligatorios

Los doce requisitos aplican a todos los proyectos, independientemente de su temática y tecnología.

| ID | Requisito | Criterio de cumplimiento |
| --- | --- | --- |
| RF01 | Aplicación móvil instalable | Generar una APK funcional que se pueda instalar y ejecutar en un dispositivo Android de manera independiente del entorno de desarrollo. |
| RF02 | Navegación funcional | Implementar **al menos cinco pantallas funcionales**, coherentes con el propósito de la app y conectadas por un sistema de navegación. |
| RF03 | Autenticación | Integrar la autenticación con el backend y gestionar adecuadamente la sesión del usuario. |
| RF04 | Integración con servicios remotos | Consumir información real mediante una API, con operaciones de consulta y **al menos una operación que modifique información en el servidor**. |
| RF05 | Persistencia local | Almacenar de forma persistente información obtenida de los servicios remotos y conservarla al cerrar y volver a iniciar la app. |
| RF06 | Inicio sin conexión | Tras una primera inicialización exitosa, poder cerrar completamente la app y volver a ejecutarla sin Internet, respetando las políticas de acceso y sesión implementadas. |
| RF07 | Consulta offline | Navegar y consultar datos almacenados, incluidos **listados y detalles**, sin depender de solicitudes exitosas al servidor. |
| RF08 | Estado de conectividad | Informar al usuario cuando falte conexión o cuando los servicios remotos estén indisponibles. |
| RF09 | Actualización de información | Actualizar los datos locales al recuperar la comunicación con el servidor. Puede hacerse de manera automática o manual. |
| RF10 | Última actualización | Mostrar la fecha y la hora de la última actualización exitosa de la información consultada. |
| RF11 | Degradación controlada | Gestionar las funciones que requieren comunicación remota. Comunicar el éxito de una operación únicamente cuando lo confirme el servidor. |
| RF12 | Cierre de sesión | Permitir cerrar la sesión, invalidar las credenciales locales y evitar el acceso indebido a información de otros usuarios del dispositivo. |

### Funcionamiento Offline First

| Nivel | Alcance | Exigencia |
| --- | --- | --- |
| 1 · Interfaz offline | Iniciar la aplicación y navegar sin conexión. | Obligatorio. |
| 2 · Lectura offline | Consultar información descargada previamente y almacenada de forma persistente. | Obligatorio. |
| 3 · Escritura offline | Registrar operaciones localmente y sincronizarlas después con el servidor. | Opcional. |

La interfaz y los datos previamente obtenidos deben estar disponibles localmente. El aviso de conectividad por sí solo resulta insuficiente. La escritura local diferida es opcional y la operación remota de modificación del RF04 sigue siendo obligatoria.

## 05. Requisitos no funcionales

| ID | Atributo de calidad | Criterio de cumplimiento |
| --- | --- | --- |
| RNF01 | Disponibilidad local | Mantener disponibles las funciones locales al perder la comunicación con los servicios remotos. |
| RNF02 | Resiliencia | Gestionar fallos de conexión, respuestas inválidas, errores del servidor y tiempos de espera. La interfaz debe seguir operativa y la app debe evitar cierres inesperados. |
| RNF03 | Interoperabilidad | Definir claramente los contratos y mecanismos de intercambio de información con los servicios remotos. |
| RNF04 | Mantenibilidad | Separar en el código la interfaz, la lógica de aplicación, la comunicación remota y la persistencia local. |
| RNF05 | Usabilidad | Proporcionar una interfaz coherente y adaptable a dispositivos móviles, con navegación comprensible y retroalimentación sobre las operaciones. |
| RNF06 | Rendimiento | Evitar solicitudes remotas innecesarias, cargas indefinidas y operaciones que bloqueen la interfaz. Configurar tiempos de espera finitos y mostrar indicadores de carga cuando corresponda. |
| RNF07 | Seguridad | Proteger credenciales y tokens con mecanismos adecuados de almacenamiento, usar HTTPS para servicios desplegados públicamente y mantener los secretos fuera del código fuente. |
| RNF08 | Integridad de datos | Evitar pérdida o corrupción de datos locales durante actualizaciones fallidas. Diferenciar los datos almacenados de los confirmados recientemente por el servidor. |
| RNF09 | Portabilidad | Usar una tecnología compatible con desarrollo móvil y documentar los destinos adicionales admitidos, considerando las limitaciones de sus dependencias. |
| RNF10 | Observabilidad | Registrar errores de comunicación, consultas locales, actualizaciones de información y otros eventos relevantes. Excluir información sensible de los registros. |
| RNF11 | Independencia de ejecución | La aplicación compilada debe cargar su interfaz y ejecutarse sin IDE, servidor de desarrollo, Expo Go ni servicio equivalente. |

## 06. Arquitectura de referencia

La organización arquitectónica debe gestionar de forma diferenciada las fuentes locales y remotas. El enunciado propone este flujo de responsabilidades.

```text
Capa de presentación (pantallas, componentes y navegación)
    ↓
Lógica de aplicación (reglas, estados y operaciones)
    ↓
Repositorio o gestor de datos (coordinación de fuentes)
    ├── Fuente local (persistencia en el dispositivo)
    └── Fuente remota (APIs y servicios distribuidos)
```

Se permiten otras estructuras y patrones que mantengan una separación adecuada de responsabilidades. Entre las opciones de persistencia figuran SQLite, Drift, Room, IndexedDB y cualquier solución compatible con la tecnología elegida. Para una PWA se debe considerar también el almacenamiento de recursos mediante Service Workers y Cache Storage.

## 07. Restricciones de implementación

El enunciado excluye las siguientes soluciones.

1. Encapsular únicamente una página web remota dentro de un WebView.
2. Depender permanentemente de un servidor de desarrollo para iniciar.
3. Presentar una interfaz que, tras la inicialización, no pueda cargar sin Internet.
4. Sustituir el consumo de servicios reales por arreglos estáticos o datos simulados.
5. Guardar información únicamente en memoria temporal.
6. Mostrar pantallas en blanco, sufrir cierres inesperados o dejar cargas indefinidas ante fallos de comunicación.
7. Ejecutar el proyecto únicamente en Expo Go, un IDE o herramientas de desarrollo equivalentes.
8. Exponer contraseñas, claves privadas, tokens o credenciales sensibles en el repositorio.

Se permiten WebView, Ionic, Capacitor y otras tecnologías de empaquetado web con los recursos necesarios para iniciar y utilizar la interfaz disponibles localmente y con el cumplimiento de los requisitos de autonomía offline.

## 08. Protocolo de pruebas de supervivencia

El equipo debe demostrar los siguientes casos mediante pruebas funcionales. Se deben probar por separado **la pérdida de conectividad del dispositivo** y **la indisponibilidad del backend con Internet activo**.

| Prueba | Procedimiento | Resultado esperado |
| --- | --- | --- |
| P01 | Instalar la APK en un dispositivo Android. | La app se instala y ejecuta correctamente. |
| P02 | Autenticarse y consultar información remota. | Se obtienen datos reales del servidor. |
| P03 | Activar el modo avión y verificar que Wi-Fi y datos móviles estén desactivados. | La app reconoce o gestiona la pérdida de conectividad. |
| P04 | Cerrar completamente la app y volver a iniciarla sin conexión. | La interfaz carga correctamente sin depender del servidor. |
| P05 | Navegar y consultar información almacenada. | Los datos persisten y se pueden consultar sin Internet. |
| P06 | Intentar una operación que requiera confirmación remota. | La app gestiona la operación y solo comunica el éxito si recibe confirmación. |
| P07 | Restablecer la conexión y actualizar la información. | Se recupera la comunicación y se actualizan los datos locales. |
| P08 | Modificar un dato en el servidor y actualizar desde la app. | El cambio se refleja en la app y en su almacenamiento local. |
| P09 | Detener el backend propio o simular su indisponibilidad, manteniendo Internet activo. | La app conserva las funciones locales y gestiona el fallo remoto. |
| P10 | Restablecer el funcionamiento del backend. | La app recupera la comunicación sin reinstalarse. |

## 09. Desafíos adicionales opcionales

- Compilar y distribuir una versión ejecutable para Windows, Linux o macOS.
- Generar una versión adicional para iOS.
- Distribuir una versión web o PWA adicional.
- Permitir el registro y la modificación de información sin conexión.
- Implementar una cola persistente de operaciones pendientes.
- Sincronizar automáticamente las operaciones al recuperar la conexión.
- Incorporar mecanismos de idempotencia y resolución de conflictos.
- Incorporar comunicación en tiempo real mediante WebSocket.
- Integrar notificaciones o capacidades propias del dispositivo.

Para acreditar distribución en escritorio se requiere un ejecutable o instalador funcional. Abrir la aplicación en un navegador convencional queda fuera de esa demostración. Los desafíos opcionales amplían la exploración tecnológica y arquitectónica y se suman a los requisitos obligatorios.

## 10. Autonomía de aprendizaje e inteligencia artificial

Se espera que el equipo explore tecnologías que quizá desconozca y desarrolle su capacidad de investigar, aprender, experimentar y resolver problemas de manera autónoma. Durante todo el proceso se permite consultar documentación oficial, tutoriales y repositorios de referencia, así como usar asistentes de programación y herramientas de IA.

Cada integrante debe entender las decisiones adoptadas, la arquitectura implementada, los mecanismos de persistencia y la conducta de la aplicación ante fallos. El equipo debe aplicar criterio profesional para validar las soluciones, adaptarse a nuevas tecnologías y defender técnicamente la implementación.

## 11. Repositorio del proyecto

El proyecto completo se debe publicar en **un repositorio público de GitHub**. Su contenido mínimo incluye lo siguiente.

- Código fuente completo de la app móvil.
- Código fuente de los servicios desarrollados o enlaces públicos a los repositorios de los servicios reutilizados.
- Archivos de configuración y dependencias necesarias.
- Archivo de ejemplo de variables de entorno, cuando corresponda.
- APK compilada y lista para instalar, preferentemente mediante GitHub Releases.
- Ejecutables para plataformas adicionales, si se desarrollaron.
- Diagrama de arquitectura.
- Evidencias de las pruebas realizadas.
- `README.md` con la documentación completa.

### Estructura referencial

```text
nombre-del-proyecto/
├── mobile/               Código fuente de la aplicación
├── backend/              Servicios desarrollados, si aplica
├── docs/
│   ├── arquitectura.md
│   └── pruebas.md
├── assets/
├── .env.example
├── .gitignore
└── README.md

GitHub Releases
└── v1.0.0
    ├── aplicacion.apk
    └── ejecutable-escritorio.zip (opcional)
```

### Contenido mínimo del README.md

1. Nombre y descripción de la aplicación.
2. Integrantes del equipo.
3. Tecnologías utilizadas y justificación de su selección.
4. Requisitos e instrucciones de instalación.
5. Instrucciones de compilación y generación de la APK.
6. Configuración de los servicios remotos.
7. Descripción y diagrama de la arquitectura implementada.
8. Mecanismos de persistencia local.
9. Estrategia de funcionamiento offline.
10. Manejo de errores y recuperación de conectividad.
11. Resultados de las pruebas realizadas.
12. Limitaciones conocidas y funcionalidades adicionales.
13. Enlace de descarga de la APK.
14. Enlace al video de demostración.

## 12. Video de demostración y defensa

El video debe durar **entre 5 y 8 minutos** y todos los integrantes deben participar en la explicación y demostración de la solución.

1. Presentación general de la app y su propósito.
2. Tecnología seleccionada y justificación.
3. Explicación de la arquitectura implementada.
4. Demostración de la APK instalada en un dispositivo Android.
5. Consumo de información real desde los servicios remotos.
6. Explicación del almacenamiento persistente local.
7. Demostración del funcionamiento en modo avión.
8. Cierre y reapertura de la app sin conexión.
9. Consulta de información previamente almacenada.
10. Recuperación de conectividad y actualización de datos.
11. Demostración del comportamiento ante la indisponibilidad del backend.
12. Explicación de las funcionalidades adicionales, si corresponde.
13. Conclusiones técnicas y dificultades encontradas.

La defensa debe mostrar el funcionamiento real de la aplicación. Las diapositivas, capturas estáticas o explicaciones exclusivamente teóricas por sí solas resultan insuficientes.

## 13. Entrega en el aula virtual

Se carga **un único PDF** que centralice los enlaces públicos a los recursos desarrollados. El nombre sugerido es `GrupoXX_BeyondTheBrowser.pdf`.

1. Identificación de la asignatura.
2. Nombre del proyecto.
3. Nombres completos de los integrantes.
4. Tecnología de desarrollo seleccionada.
5. Breve descripción de la solución.
6. Enlace público al repositorio de GitHub.
7. Enlace público de descarga de la APK.
8. Enlace público al video de demostración y defensa.
9. Enlace a los ejecutables adicionales, si corresponde.

El código fuente, la APK, los ejecutables y el video se ponen a disposición mediante los enlaces del PDF. Antes de entregar, es obligatorio verificar **todos los enlaces** en una ventana privada o en un dispositivo sin una sesión iniciada por miembros del equipo. Los recursos deben abrir o descargarse sin solicitar permisos adicionales. Un enlace privado, eliminado, incorrecto o inaccesible impide verificar los criterios correspondientes.

## 14. Criterios de evaluación

| Criterio | Ponderación |
| --- | ---: |
| Desarrollo móvil, compilación e instalación de la APK | 20 % |
| Funcionamiento y navegación sin conexión | 25 % |
| Persistencia local y actualización de información | 20 % |
| Arquitectura, autenticación e integración con servicios remotos | 15 % |
| Resiliencia, gestión de fallos y recuperación | 10 % |
| Experiencia de usuario y organización de la aplicación | 5 % |
| Documentación, repositorio y defensa técnica | 5 % |
| **Total** | **100 %** |

La reflexión final del enunciado pide que la app siga siendo útil cuando los servicios dejen de responder. Resume el trabajo como investigar, aprender, construir, compilar, distribuir y evaluar.

## Cobertura de las capturas

| Captura | Contenido incorporado |
| --- | --- |
| 1 | Presentación del reto y declarativa de la actividad. |
| 2 | Objetivos de aprendizaje y tecnologías permitidas. |
| 3 | Requisitos funcionales RF01 a RF12. |
| 4 | Niveles de autonomía Offline First. |
| 5 | Requisitos no funcionales RNF01 a RNF11. |
| 6 | Arquitectura de referencia y opciones de persistencia. |
| 7 | Restricciones y pruebas P01 a P10. |
| 8 | Diferencia entre pérdida de Internet y caída del backend, desafíos opcionales y uso de IA. |
| 9 | Repositorio, estructura referencial y contenido del README. |
| 10 | Video de defensa y PDF de entrega. |
| 11 | Verificación de enlaces, rúbrica y reflexión final. |
