/**
 * Configuración dinámica de Expo: completa app.json con valores que no deben
 * estar en el repositorio.
 *
 * La clave de Google Maps para Android se lee de EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
 * (archivo .env en local; variable de entorno de EAS en builds en la nube).
 * Debe estar restringida al paquete com.transcoralv.tracking en Google Cloud.
 */
module.exports = ({ config }) => {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    console.warn(
      "[app.config] Falta EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: los mapas de Android no cargarán.",
    );
  }
  return {
    ...config,
    android: {
      ...config.android,
      config: {
        ...(config.android && config.android.config),
        googleMaps: { apiKey },
      },
    },
  };
};
