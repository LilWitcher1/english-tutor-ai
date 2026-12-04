export const GOOGLE_AI_STUDIO_APIKEY_URL = 'https://aistudio.google.com/apikey';

export interface ApiKeyGuideStep {
  step: number;
  title: string;
  body: string;
  tip?: string;
}

export interface ApiKeyGuideFaq {
  question: string;
  answer: string;
}

export const API_KEY_GUIDE_SUMMARY = {
  title: 'Cómo obtener tu clave gratis en 1 minuto',
  badge: 'Gratis · Sin tarjeta',
  intro:
    'Esta app usa tu propia cuenta gratuita de Google para conversar con tu tutor IA. No necesitas saber programación ni registrar tarjeta bancaria.',
} as const;

export const API_KEY_GUIDE_STEPS: readonly ApiKeyGuideStep[] = [
  {
    step: 1,
    title: 'Abre Google AI Studio',
    body: 'Pulsa el botón de abajo para abrir aistudio.google.com/apikey en tu navegador e inicia sesión con tu cuenta normal de Google o Gmail.',
    tip: 'Si es tu primera vez y aparece un aviso de términos de uso, márcalo y acéptalo.',
  },
  {
    step: 2,
    title: 'Busca o crea tu clave gratis',
    body: 'En cuentas nuevas, Google suele crear automáticamente una clave lista para usar. Si ya ves una en pantalla, salta al paso 3; si no, pulsa «Create API key» (o «Crear clave de API») y acepta crear un proyecto nuevo si te pregunta.',
  },
  {
    step: 3,
    title: 'Copia el código completo',
    body: 'Pulsa el botón Copiar junto a tu clave. Verás un texto largo sin espacios que empieza por AIza... o AQ.... (ambos formatos funcionan igual).',
  },
  {
    step: 4,
    title: 'Pégala aquí y pulsa Guardar',
    body: 'Vuelve a la app, pega ese código en la casilla «Clave gratuita (recomendada)» y pulsa Guardar. No hace falta rellenar ninguna clave de pago.',
  },
  {
    step: 5,
    title: '¡Listo para practicar inglés!',
    body: 'Tu clave queda cifrada únicamente en tu dispositivo. Ya puedes pulsar Empezar para hacer tu prueba de nivel y hablar con tu tutor.',
  },
];

export const API_KEY_GUIDE_FAQ: readonly ApiKeyGuideFaq[] = [
  {
    question: '¿Cuesta dinero o pide tarjeta bancaria?',
    answer:
      'No. El nivel gratuito de Google AI Studio es gratis y no pide tarjeta bancaria ni suscripción.',
  },
  {
    question: '¿Tengo que rellenar la «Clave de pago»?',
    answer:
      'No. Es 100 % opcional y avanzada (solo para quienes activan facturación en Google Cloud). Puedes dejarla vacía siempre.',
  },
  {
    question: '¿Es seguro pegar mi clave en la app?',
    answer:
      'Sí. Se guarda cifrada únicamente en tu teléfono o PC (SecureStore en Android y DPAPI en Windows), nunca se envía a terceros ni entra en copias de seguridad JSON, y puedes eliminarla o revocarla en Google AI Studio cuando quieras.',
  },
  {
    question: '¿Qué hago si dice formato inválido o no me deja crearla?',
    answer:
      'Comprueba que copiaste el código entero empezando por AIza o AQ. sin espacios ni la dirección web. Si usas una cuenta del trabajo o universidad con restricciones, prueba con una cuenta personal @gmail.com.',
  },
];
