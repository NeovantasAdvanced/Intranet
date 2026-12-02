# Preparación del catálogo privado de proyectos

La fuente maestra inicial es `scripts/fixtures/Tabla proyectos.xlsx`. El importador `scripts/import-project-catalog.py` lee el XLSX sin publicar sus datos y genera, por defecto, tres artefactos locales en `.tmp-neo-project-catalog/`:

- `projects.json`: catálogo normalizado con los 19 campos originales, copias `original`, identificador estable y campos auxiliares.
- `quality-report.json`: recuento, vacíos, duplicados y correspondencias SharePoint.
- `sharepoint-correspondences.json`: resolución de `RUTA` sin inventar URLs.

Ejecutar:

```powershell
py scripts/import-project-catalog.py
py scripts/tests/project-catalog-import.py
```

El importador falla antes de escribir resultados si faltan encabezados o si detecta una colisión de identificadores. Los artefactos están excluidos de Git y el Excel tampoco debe añadirse al repositorio.

## Identidad y actualizaciones

El `projectId` se calcula con cliente, resumen, año y persona de contacto. No depende directamente de `PROYECTO` ni de `RUTA`, para evitar cambios de identidad por correcciones editoriales de nombre o ubicación. Si esos campos de identidad cambiasen sustancialmente, la revisión deberá aprobarse manualmente.

Los valores originales se conservan. `AÑO_NORMALIZADO` separa inicio, fin y actividad; los campos `SESGOS`, `KEYWORDS` y `ENTREGABLES` conservan el texto y añaden listas auxiliares.

## SharePoint

La resolución se hace contra `api/data/sharepointCatalog.json` en este orden:

1. nombre de archivo exacto;
2. nombre de archivo normalizado sin acentos ni diferencias de mayúsculas/espacios;
3. carpeta de cliente del repositorio RP;
4. no encontrado.

Las correspondencias ambiguas se mantienen sin URL. La carpeta de cliente no se considera un enlace al documento original; solo es una ubicación verificada del cliente.

## Publicación privada pendiente

Esta fase no publica datos reales en Azure. La integración prevista debe escribir una versión inmutable bajo un prefijo privado, por ejemplo `project-catalog/versions/<version>/projects.json`, y actualizar `project-catalog/current.json` mediante una escritura condicional. Si la importación, validación o subida falla, no se debe modificar el manifiesto `current.json`; por tanto, la última versión válida permanece activa.

La autorización reutilizará inicialmente el permiso backend `neo` para consultas y `admin` para publicar. El permiso `repositories` no se considera suficiente por sí solo para revelar el catálogo completo: el catálogo contiene clientes, impactos y rutas. Antes de integrar Neo debe confirmarse que el ámbito de usuarios con `neo` está autorizado para este conjunto de metadatos o definirse un control adicional. Esta fase deja deliberadamente la integración deshabilitada.

## Integración controlada

La integración de consultas usa `api/_shared/project-catalog-storage.cjs` y `api/_shared/project-catalog-search.cjs`. Se activa únicamente cuando `PROJECT_CATALOG_ENABLED=true` y el usuario pasa ambas autorizaciones backend: `neo` y `repositories`. La configuración de lectura utiliza `PROJECT_CATALOG_STORAGE_ACCOUNT`, `PROJECT_CATALOG_CONTAINER` y `PROJECT_CATALOG_READ_SAS_TOKEN`; si no se indican, se reutilizan como fallback las variables de lectura del índice privado existente.

La recuperación ya no depende de una lista fija de palabras de intención. Cuando el catálogo está autorizado se consulta la versión cacheada y el motor construye vocabulario dinámico de clientes, sectores, países, responsables, áreas, productos, sesgos y keywords. La relevancia exige coincidencias con ese vocabulario; las preguntas ajenas al catálogo devuelven cero proyectos y no añaden contexto de proyecto a OpenAI. Se aplican normalización de acentos, variantes singulares/plurales y sinónimos de dominio.

Las agregaciones se calculan antes de limitar los ejemplos. Cada resultado agregado incluye `total` del catálogo, `matchedCount` tras filtros y la distribución calculada. La respuesta debe citar la referencia agregada validada; los ejemplos recuperados no pueden presentarse como el total.

La caché vive solo en memoria de la instancia de Functions, dura un minuto y vuelve a leer `project-catalog/current.json` para detectar un cambio de versión. Si el catálogo falla, la recuperación documental existente continúa sin resultados de proyectos. No se registran proyectos, impactos, rutas ni URLs en los logs de diagnóstico.

Para publicar posteriormente, se debe subir primero la versión calculada bajo `project-catalog/versions/<hash>/`, validar sus tres JSON y actualizar `project-catalog/current.json` con `ifMatch` sobre el ETag actual. La publicación no debe cambiar el manifiesto si falla cualquiera de los pasos.

El comando reproducible preparado es:

```powershell
$env:PROJECT_CATALOG_STORAGE_ACCOUNT = '...'
$env:PROJECT_CATALOG_CONTAINER = 'neovantas-knowledge'
$env:PROJECT_CATALOG_WRITE_SAS_TOKEN = '...'
$env:PROJECT_CATALOG_INPUT_DIR = '.tmp-neo-project-catalog'
node api/scripts/publish-project-catalog.cjs
```

El SAS de escritura debe mantenerse solo en el entorno administrativo de publicación; no debe configurarse como variable `VITE_` ni en el runtime de Neo. El proceso escribe primero los tres JSON bajo una versión hash inmutable y después actualiza `project-catalog/current.json` de forma condicional. Si hay una actualización concurrente o falla la validación, el manifiesto anterior permanece vigente.

Para recuperar una versión anterior, primero comprobar que sus tres blobs existen y después ejecutar:

```powershell
node api/scripts/publish-project-catalog.cjs --rollback 0123456789abcdef
```

La lectura de Neo requiere `PROJECT_CATALOG_READ_SAS_TOKEN`, que puede reutilizar la credencial de lectura del índice privado si tiene únicamente permisos de lectura/listado en el contenedor. No debe reutilizarse un SAS de escritura en la aplicación.
