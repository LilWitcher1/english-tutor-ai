import type { MiniStory } from './miniStoriesTypes';

export const MINI_STORIES_BATCH_B: readonly MiniStory[] = [
  // 8. New #14 (Job interview)
  {
    id: 'elevator_interview',
    category: 'Trabajo',
    cefrLevel: 'B1',
    titleEn: 'The Elevator Interview',
    titleEs: 'La entrevista en el ascensor',
    teaserEs:
      'Daniel llega nervioso a una entrevista de trabajo y ayuda a un chico en zapatillas que derrama café en el ascensor.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'daniel',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'daniel',
        name: 'Daniel',
        roleTitleEs: 'Candidato nervioso',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 1.0,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#38BDF8',
          skinColor: '#F1C27D',
          hairColor: '#3B2F2F',
          shirtColor: '#2563EB',
          hairStyle: 'short',
          accessory: 'tie',
        },
      },
      {
        id: 'founder',
        name: 'Liam',
        roleTitleEs: 'Chico en zapatillas',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_fenrir',
        geminiVoice: 'Iapetus',
        gender: 'M',
        pitch: 0.96,
        avatar: {
          bgColor: '#312E81',
          accentColor: '#34D399',
          skinColor: '#FFDBAC',
          hairColor: '#64748B',
          shirtColor: '#0F766E',
          hairStyle: 'parted',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's8-1',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'Five minutes before his biggest job interview of the year, Daniel stepped into the office elevator wearing his best suit.',
        textEs:
          'Cinco minutos antes de su entrevista de trabajo más importante del año, Daniel entró en el ascensor con su mejor traje.',
        vocabHighlights: [
          { phrase: 'job interview', translation_es: 'entrevista de trabajo' },
          { phrase: 'suit', translation_es: 'traje' },
        ],
      },
      {
        kind: 'line',
        id: 's8-2',
        speakerId: 'narrator',
        mood: 'surprised',
        textEn:
          'A guy in jeans and old sneakers rushed in holding three coffees, tripped slightly, and spilled half a cup across the floor.',
        textEs:
          'Un chico en vaqueros y zapatillas viejas entró deprisa con tres cafés, tropezó un poco y derramó medio vaso por el suelo.',
        vocabHighlights: [
          { phrase: 'tripped', translation_es: 'tropezó' },
          { phrase: 'spilled', translation_es: 'derramó' },
        ],
      },
      {
        kind: 'line',
        id: 's8-3',
        speakerId: 'daniel',
        mood: 'happy',
        textEn:
          'Whoa, hang on—I have napkins in my bag! Do not worry, coffee tastes better on Monday mornings when someone else cleans it up.',
        textEs:
          '¡Eh, espera, llevo servilletas en la mochila! No te preocupes, el café sabe mejor los lunes cuando lo limpia otro.',
        vocabHighlights: [
          { phrase: 'napkins', translation_es: 'servilletas' },
        ],
      },
      {
        kind: 'line',
        id: 's8-4',
        speakerId: 'founder',
        mood: 'laughing',
        textEn:
          'Haha, thanks! You are way calmer than most people before an interview. Good luck upstairs!',
        textEs:
          'Jaja, ¡gracias! Estás mucho más tranquilo que la mayoría antes de una entrevista. ¡Mucha suerte arriba!',
      },
      {
        kind: 'quiz',
        id: 's8-q1',
        quizType: 'comprehension',
        promptEs: '¿Cómo reaccionó Daniel cuando el desconocido derramó el café?',
        options: [
          'Se enfadó porque manchó su traje nuevo.',
          'Sacó servilletas, ayudó a limpiar y bromeó para quitar tensión.',
          'Salió del ascensor sin decir nada.',
        ],
        correctIndex: 1,
        feedbackEs:
          'Mantuvo la calma, ayudó con servilletas e hizo un chiste amable.',
      },
      {
        kind: 'line',
        id: 's8-5',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'Twenty minutes later, Daniel finished answering tough technical questions with a very serious hiring manager. Suddenly, the door opened.',
        textEs:
          'Veinte minutos después, Daniel terminó de responder preguntas técnicas difíciles ante una responsable de selección muy seria. De pronto se abrió la puerta.',
        vocabHighlights: [
          { phrase: 'hiring manager', translation_es: 'responsable de contratación' },
        ],
      },
      {
        kind: 'line',
        id: 's8-6',
        speakerId: 'founder',
        mood: 'playful',
        textEn:
          'Hey again, Daniel! Quick coffee delivery. Sandra checks your coding skills—and I am the founder. I just check how you treat people when nobody is watching.',
        textEs:
          '¡Hola de nuevo, Daniel! Entrega rápida de café. Sandra revisa tus conocimientos técnicos… y yo soy el fundador. Yo solo compruebo cómo tratas a la gente cuando nadie mira.',
        vocabHighlights: [
          { phrase: 'founder', translation_es: 'fundador' },
          { phrase: 'treat people', translation_es: 'tratas a la gente' },
        ],
      },
      {
        kind: 'quiz',
        id: 's8-q2',
        quizType: 'listening_pick',
        promptEs: 'Escucha al fundador y completa qué comprobó en el ascensor:',
        audioLineEn: 'I just check how you treat people when nobody is watching.',
        displayMaskedEn: 'I just check how you ____ when nobody is watching.',
        speakerId: 'founder',
        options: ['dress for work', 'treat people', 'solve math'],
        correctIndex: 1,
        feedbackEs:
          'Quería ver cómo trata a las personas ("treat people") fuera de la sala.',
      },
      {
        kind: 'line',
        id: 's8-7',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Daniel got the job offer before he even reached the subway—plus a free coffee voucher on his first desk.',
        textEs:
          'Daniel recibió la oferta de trabajo antes incluso de llegar al metro, además de un vale de café gratis en su nueva mesa.',
        vocabHighlights: [
          { phrase: 'job offer', translation_es: 'oferta de empleo' },
        ],
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'suit', es: 'traje' },
      { id: 'm2', en: 'spilled', es: 'derramó' },
      { id: 'm3', en: 'napkins', es: 'servilletas' },
      { id: 'm4', en: 'founder', es: 'fundador' },
      { id: 'm5', en: 'job offer', es: 'oferta de empleo' },
    ],
    shadowingLineEn:
      'I just check how you treat people when nobody is watching.',
    shadowingLineEs:
      'Yo solo me fijo en cómo tratas a la gente cuando nadie está mirando.',
    shadowingSpeakerId: 'founder',
    reflectionPromptEn:
      'Do you think attitude matters more than technical skills in a team?',
    reflectionPromptEs:
      '¿Crees que la actitud pesa más que la técnica en un equipo? Respóndelo en inglés.',
  },

  // 9. New #15 (London Knowledge + real fact)
  {
    id: 'london_tour_guide',
    category: 'Viajes',
    cefrLevel: 'B1',
    titleEn: 'The Accidental Tour Guide',
    titleEs: 'El guía turístico accidental',
    teaserEs:
      'En Londres, dos viajeros siguen fascinados a un hombre con paraguas amarillo que recita datos increíbles… y al final le dan propina.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'arthur',
    narratorAccent: 'en-GB',
    characters: [
      {
        id: 'ana',
        name: 'Ana',
        roleTitleEs: 'Turista curiosa',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_heart',
        geminiVoice: 'Aoede',
        gender: 'F',
        pitch: 1.03,
        avatar: {
          bgColor: '#0F766E',
          accentColor: '#FDE68A',
          skinColor: '#F1C27D',
          hairColor: '#4A3728',
          shirtColor: '#14B8A6',
          hairStyle: 'bob',
        },
      },
      {
        id: 'arthur',
        name: 'Arthur',
        roleTitleEs: 'Hombre del paraguas',
        accent: 'en-GB',
        kokoroVoiceId: 'kokoro:bm_george',
        geminiVoice: 'Charon',
        gender: 'M',
        pitch: 0.96,
        avatar: {
          bgColor: '#1E3A8A',
          accentColor: '#FBBF24',
          skinColor: '#FFDBAC',
          hairColor: '#334155',
          shirtColor: '#1E40AF',
          hairStyle: 'short',
          accessory: 'beret',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's9-1',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Walking through foggy London streets, Ana noticed a man holding a bright yellow umbrella and describing every building out loud.',
        textEs:
          'Caminando por las calles con niebla de Londres, Ana vio a un hombre con paraguas amarillo describiendo cada edificio en voz alta.',
        vocabHighlights: [
          { phrase: 'foggy', translation_es: 'con niebla' },
          { phrase: 'out loud', translation_es: 'en voz alta' },
        ],
      },
      {
        kind: 'line',
        id: 's9-2',
        speakerId: 'arthur',
        mood: 'happy',
        textEn:
          'Left onto Bow Street, past the Royal Opera House, turn right at the narrow alley—careful, one-way traffic after four!',
        textEs:
          'Izquierda hacia Bow Street, pasando la Ópera Real, giro a la derecha por el callejón estrecho… ojo, sentido único después de las cuatro.',
        vocabHighlights: [
          { phrase: 'narrow alley', translation_es: 'callejón estrecho' },
          { phrase: 'one-way traffic', translation_es: 'tráfico de sentido único' },
        ],
      },
      {
        kind: 'line',
        id: 's9-3',
        speakerId: 'ana',
        mood: 'happy',
        textEn:
          'Wait, this free walking tour is brilliant! Look how much he knows without checking Google Maps.',
        textEs:
          'Oye, ¡este free tour es buenísimo! Mira cuánto sabe sin mirar Google Maps.',
      },
      {
        kind: 'quiz',
        id: 's9-q1',
        quizType: 'fill_line',
        promptEs: '¿Cómo se dice "en voz alta" en inglés según el texto?',
        options: ['out loud', 'in quiet', 'by heart'],
        correctIndex: 0,
        feedbackEs:
          '"Out loud" significa "en voz alta" (y "by heart" es "de memoria").',
      },
      {
        kind: 'line',
        id: 's9-4',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'After twenty fascinating minutes, the man stopped by Trafalgar Square, sighed with relief, and checked his pocket watch.',
        textEs:
          'Tras veinte minutos fascinantes, el hombre se detuvo junto a Trafalgar Square, suspiró aliviado y miró su reloj de bolsillo.',
        vocabHighlights: [
          { phrase: 'sighed with relief', translation_es: 'suspiró aliviado' },
        ],
      },
      {
        kind: 'line',
        id: 's9-5',
        speakerId: 'ana',
        mood: 'happy',
        textEn:
          'Excuse us! That was the best London tour ever. Here is twenty pounds—when does your next group start?',
        textEs:
          '¡Disculpa! Ha sido el mejor tour de Londres. Toma veinte libras… ¿cuándo sale tu próximo grupo?',
      },
      {
        kind: 'line',
        id: 's9-6',
        speakerId: 'arthur',
        mood: 'laughing',
        textEn:
          'Oh, bless you—I am not a tour guide! I was rehearsing out loud for "The Knowledge", the London black-cab exam! Did I sound convincing?',
        textEs:
          'Ay, gracias… ¡pero no soy guía turístico! Estaba repasando en voz alta para "The Knowledge", el examen de los taxis negros de Londres. ¿Soné convincente?',
        vocabHighlights: [
          { phrase: 'rehearsing', translation_es: 'ensayando / repasando' },
          { phrase: 'convincing', translation_es: 'convincente' },
        ],
      },
      {
        kind: 'quiz',
        id: 's9-q2',
        quizType: 'comprehension',
        promptEs: '¿Qué estaba haciendo en realidad el hombre del paraguas?',
        options: [
          'Dando un tour privado caro.',
          'Grabando un vídeo para redes sociales.',
          'Estudiando de memoria las calles para el examen de taxista de Londres.',
        ],
        correctIndex: 2,
        feedbackEs:
          '¡Estaba ensayando el durísimo examen oficial de taxista londinense!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'foggy', es: 'con niebla' },
      { id: 'm2', en: 'out loud', es: 'en voz alta' },
      { id: 'm3', en: 'narrow alley', es: 'callejón estrecho' },
      { id: 'm4', en: 'rehearsing', es: 'ensayando' },
      { id: 'm5', en: 'relief', es: 'alivio' },
    ],
    shadowingLineEn:
      'Wait, I am not a tour guide—I was studying for my taxi exam!',
    shadowingLineEs:
      'Espera, no soy guía turístico: ¡estaba estudiando para mi examen de taxi!',
    shadowingSpeakerId: 'arthur',
    reflectionPromptEn:
      'Would you ever dare drive a black cab in a huge city without GPS?',
    reflectionPromptEs:
      '¿Te atreverías a conducir un taxi por una gran ciudad sin usar GPS?',
    curiousFactEs:
      'Dato curioso real: "The Knowledge" es uno de los exámenes de memoria más difíciles del mundo. Los aspirantes a taxista de Londres tardan entre 3 y 4 años en memorizar más de 25,000 calles y 20,000 puntos de interés sin usar mapas.',
  },

  // 10. New #19 (Modern group chat twist)
  {
    id: 'wrong_group_chat',
    category: 'Social',
    cefrLevel: 'B1',
    titleEn: 'The Surprise Party Chat',
    titleEs: 'El grupo equivocado de la sorpresa',
    teaserEs:
      'Sam manda el plan secreto de la fiesta sorpresa por WhatsApp… y dos segundos después descubre a quién incluyó en el grupo.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'sam',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'sam',
        name: 'Sam',
        roleTitleEs: 'Organizador en pánico',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 1.04,
        avatar: {
          bgColor: '#312E81',
          accentColor: '#F472B6',
          skinColor: '#FFDBAC',
          hairColor: '#4A3728',
          shirtColor: '#4F46E5',
          hairStyle: 'spiky',
        },
      },
      {
        id: 'alex',
        name: 'Alex',
        roleTitleEs: 'El cumpleañero',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_fenrir',
        geminiVoice: 'Iapetus',
        gender: 'M',
        pitch: 0.97,
        avatar: {
          bgColor: '#064E3B',
          accentColor: '#34D399',
          skinColor: '#E0AC69',
          hairColor: '#1E293B',
          shirtColor: '#059669',
          hairStyle: 'short',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's10-1',
        speakerId: 'narrator',
        mood: 'playful',
        textEn:
          'Sam wanted to throw an unforgettable surprise birthday party for his best friend Alex, so he created a secret group chat.',
        textEs:
          'Sam quería montar una fiesta sorpresa inolvidable para su mejor amigo Alex, así que creó un grupo secreto de chat.',
        vocabHighlights: [
          { phrase: 'throw a party', translation_es: 'organizar / montar una fiesta' },
          { phrase: 'unforgettable', translation_es: 'inolvidable' },
        ],
      },
      {
        kind: 'line',
        id: 's10-2',
        speakerId: 'sam',
        mood: 'happy',
        textEn:
          '"Guys, bring snacks at seven sharp! Tell Alex we are just fixing a broken shelf so he walks in completely clueless."',
        textEs:
          '"¡Chicos, traed aperitivos a las siete en punto! Decidle a Alex que solo vamos a arreglar una estantería rota para que entre sin sospechar nada."',
        vocabHighlights: [
          { phrase: 'seven sharp', translation_es: 'siete en punto' },
          { phrase: 'clueless', translation_es: 'sin enterarse de nada' },
        ],
      },
      {
        kind: 'line',
        id: 's10-3',
        speakerId: 'narrator',
        mood: 'surprised',
        textEn:
          'Then Sam noticed seven checkmarks—and saw "Alex is typing..." at the bottom of the screen. He had sent it to the main group!',
        textEs:
          'Entonces Sam vio siete tics azules… y leyó "Alex está escribiendo…" abajo. ¡Lo había mandado al grupo principal!',
      },
      {
        kind: 'quiz',
        id: 's10-q1',
        quizType: 'listening_pick',
        promptEs: 'Escucha y elige qué hora exacta pidió Sam en su mensaje:',
        audioLineEn: 'Guys, bring snacks at seven sharp!',
        displayMaskedEn: 'Guys, bring snacks at ____!',
        speakerId: 'sam',
        options: ['six thirty', 'seven sharp', 'eight o’clock'],
        correctIndex: 1,
        feedbackEs:
          '"Seven sharp" significa a las siete en punto.',
      },
      {
        kind: 'line',
        id: 's10-4',
        speakerId: 'sam',
        mood: 'surprised',
        textEn:
          '"Haha, wrong chat! That was obviously for… my cousin Alex in Canada! Totally unrelated shelf!"',
        textEs:
          '"Jaja, ¡chat equivocado! Eso obviamente era para… ¡mi primo Alex de Canadá! ¡Una estantería sin relación alguna!"',
        vocabHighlights: [
          { phrase: 'unrelated', translation_es: 'sin relación alguna' },
        ],
      },
      {
        kind: 'line',
        id: 's10-5',
        speakerId: 'alex',
        mood: 'laughing',
        textEn:
          '"Sounds like your cousin Alex has awesome friends! Tell them to make sure the broken shelf comes with chocolate cake—I promise to act shocked at seven!"',
        textEs:
          '"¡Parece que tu primo Alex tiene unos amigos geniales! Diles que la estantería rota traiga tarta de chocolate… ¡prometo poner cara de sorpresa a las siete!"',
        vocabHighlights: [
          { phrase: 'make sure', translation_es: 'asegurarse de que' },
        ],
      },
      {
        kind: 'quiz',
        id: 's10-q2',
        quizType: 'comprehension',
        promptEs: '¿Cómo reaccionó Alex ante el descuido de Sam?',
        options: [
          'Se enfadó por estropear la sorpresa.',
          'Siguió el juego con humor y pidió tarta de chocolate.',
          'Dijo que no iba a ir a las siete.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡Siguió la broma con humor y prometió fingir sorpresa a las siete!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'throw a party', es: 'montar una fiesta' },
      { id: 'm2', en: 'seven sharp', es: 'siete en punto' },
      { id: 'm3', en: 'clueless', es: 'sin enterarse' },
      { id: 'm4', en: 'make sure', es: 'asegurarse' },
      { id: 'm5', en: 'unforgettable', es: 'inolvidable' },
    ],
    shadowingLineEn:
      'I promise to act completely shocked at seven sharp!',
    shadowingLineEs: '¡Prometo actuar súper sorprendido a las siete en punto!',
    shadowingSpeakerId: 'alex',
    reflectionPromptEn:
      'Have you ever sent a text to the wrong person or group chat? What happened?',
    reflectionPromptEs:
      '¿Alguna vez enviaste un mensaje al chat equivocado? Cuéntalo brevemente en inglés.',
  },

  // 11. New #20 (Everyday humor at the mechanic)
  {
    id: 'honest_mechanic',
    category: 'Cotidiano',
    cefrLevel: 'B1',
    titleEn: 'The $400 Car Noise',
    titleEs: 'El ruido de coche de 400 dólares',
    teaserEs:
      'Nadia teme una factura enorme por un extraño golpe metálico al girar a la izquierda… hasta que el mecánico abre el maletero.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'mechanic',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'nadia',
        name: 'Nadia',
        roleTitleEs: 'Conductora preocupada',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_bella',
        geminiVoice: 'Aoede',
        gender: 'F',
        pitch: 1.01,
        avatar: {
          bgColor: '#312E81',
          accentColor: '#A5B4FC',
          skinColor: '#E0AC69',
          hairColor: '#1E293B',
          shirtColor: '#6366F1',
          hairStyle: 'bob',
        },
      },
      {
        id: 'mechanic',
        name: 'Joe',
        roleTitleEs: 'Mecánico sincero',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Charon',
        gender: 'M',
        pitch: 0.94,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#F59E0B',
          skinColor: '#F1C27D',
          hairColor: '#4A3728',
          shirtColor: '#334155',
          hairStyle: 'short',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's11-1',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'All week, Nadia heard a loud metallic clunk inside her car every single time she turned left.',
        textEs:
          'Toda la semana Nadia oyó un golpe metálico fuerte dentro de su coche cada vez que giraba a la izquierda.',
        vocabHighlights: [
          { phrase: 'metallic clunk', translation_es: 'golpe metálico seco' },
          { phrase: 'turned left', translation_es: 'giraba a la izquierda' },
        ],
      },
      {
        kind: 'line',
        id: 's11-2',
        speakerId: 'nadia',
        mood: 'thinking',
        textEn:
          'Be honest with me, Joe—is it the suspension? Please tell me this will not wipe out my rent money.',
        textEs:
          'Sé sincero conmigo, Joe: ¿es la suspensión? Por favor dime que esto no se va a comer el dinero del alquiler.',
        vocabHighlights: [
          { phrase: 'wipe out', translation_es: 'arrasar / acabar con' },
        ],
      },
      {
        kind: 'line',
        id: 's11-3',
        speakerId: 'mechanic',
        mood: 'happy',
        textEn:
          'Drop the keys here and grab a coffee across the street. Give me twenty minutes to run a full check.',
        textEs:
          'Deja aquí las llaves y tómate un café enfrente. Dame veinte minutos para hacer una revisión completa.',
        vocabHighlights: [
          { phrase: 'run a check', translation_es: 'hacer una revisión' },
        ],
      },
      {
        kind: 'quiz',
        id: 's11-q1',
        quizType: 'fill_line',
        promptEs: '¿Qué significó "wipe out my rent money" en la frase de Nadia?',
        options: [
          'Acabar por completo con el dinero del alquiler.',
          'Duplicar el sueldo del mes.',
          'Limpiar los asientos del coche.',
        ],
        correctIndex: 0,
        feedbackEs:
          '"Wipe out" significa barrer o dejar a cero (¡en este caso sus ahorros!).',
      },
      {
        kind: 'line',
        id: 's11-4',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Twenty minutes later, Nadia braced herself for a four-hundred-dollar invoice. Instead, Joe walked out carrying something shiny.',
        textEs:
          'Veinte minutos después, Nadia se preparó mentalmente para una factura de cuatrocientos dólares. En cambio, Joe salió llevando algo brillante.',
        vocabHighlights: [
          { phrase: 'braced herself', translation_es: 'se preparó para lo peor' },
          { phrase: 'invoice', translation_es: 'factura' },
        ],
      },
      {
        kind: 'line',
        id: 's11-5',
        speakerId: 'mechanic',
        mood: 'laughing',
        textEn:
          'Good news! Your brakes and suspension are brand new. The bad news? Your reusable steel water bottle was rolling around inside your spare-tire compartment!',
        textEs:
          '¡Buenas noticias! Tus frenos y suspensión están impecables. ¿La mala? ¡Tu botella metálica reutilizable iba rodando dentro del hueco de la rueda de repuesto!',
        vocabHighlights: [
          { phrase: 'spare-tire compartment', translation_es: 'hueco de la rueda de repuesto' },
        ],
      },
      {
        kind: 'line',
        id: 's11-6',
        speakerId: 'nadia',
        mood: 'laughing',
        textEn:
          'Are you kidding me?! I spent three nights losing sleep over a water bottle! How much do I owe you for checking?',
        textEs:
          '¡¿Es en serio?! ¡Llevo tres noches sin dormir por una botella de agua! ¿Cuánto te debo por mirarlo?',
      },
      {
        kind: 'line',
        id: 's11-7',
        speakerId: 'mechanic',
        mood: 'playful',
        textEn:
          'Zero dollars—just promise me you will tell this story next time somebody panics over a mystery rattle!',
        textEs:
          'Cero dólares… ¡solo prométeme que contarás esta historia la próxima vez que alguien entre en pánico por un ruidito misterioso!',
      },
      {
        kind: 'quiz',
        id: 's11-q2',
        quizType: 'comprehension',
        promptEs: '¿Qué causaba el supuesto fallo carísimo del coche?',
        options: [
          'Un problema en los frenos traseros.',
          'Una botella de acero rodando en el maletero.',
          'Un gato escondido bajo el asiento.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡Era solo su propia botella metálica golpeando al tomar las curvas!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'wipe out', es: 'acabar con / dejar a cero' },
      { id: 'm2', en: 'braced herself', es: 'se preparó para lo peor' },
      { id: 'm3', en: 'invoice', es: 'factura' },
      { id: 'm4', en: 'spare tire', es: 'rueda de repuesto' },
      { id: 'm5', en: 'rattle', es: 'traqueteo / ruidito' },
    ],
    shadowingLineEn:
      'I spent three nights losing sleep over a water bottle!',
    shadowingLineEs: '¡Llevo tres noches sin dormir por una botella de agua!',
    shadowingSpeakerId: 'nadia',
    reflectionPromptEn:
      'Have you ever worried a lot about something that turned out to have a silly, simple explanation?',
    reflectionPromptEs:
      '¿Alguna vez te preocupaste muchísimo por algo que luego tuvo una explicación tonta?',
  },

  // 12. New #21 (Work / Remote coworkers)
  {
    id: 'cafe_seat_war',
    category: 'Trabajo',
    cefrLevel: 'A2',
    titleEn: 'The Seat War at the Café',
    titleEs: 'La guerra silenciosa de la cafetería',
    teaserEs:
      'Hannah y Leo compiten en silencio cada mañana por el único enchufe de la cafetería… hasta que se cae el Wi-Fi.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'hannah',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'hannah',
        name: 'Hannah',
        roleTitleEs: 'Diseñadora remota',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_nicole',
        geminiVoice: 'Zephyr',
        gender: 'F',
        pitch: 1.02,
        avatar: {
          bgColor: '#0F766E',
          accentColor: '#5EEAD4',
          skinColor: '#FFDBAC',
          hairColor: '#92400E',
          shirtColor: '#0D9488',
          hairStyle: 'bob',
          accessory: 'glasses',
        },
      },
      {
        id: 'leo',
        name: 'Leo',
        roleTitleEs: 'Programador madrugador',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_fenrir',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 0.99,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#A5B4FC',
          skinColor: '#F1C27D',
          hairColor: '#1E293B',
          shirtColor: '#4F46E5',
          hairStyle: 'curly',
          accessory: 'headset',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's12-1',
        speakerId: 'narrator',
        mood: 'playful',
        textEn:
          'Every weekday at 8:30 AM, Hannah and a guy with big headphones raced quietly to grab the only corner table with a power outlet.',
        textEs:
          'Cada día laborable a las 8:30, Hannah y un chico con auriculares grandes competían en silencio por la única mesa de esquina con enchufe.',
        vocabHighlights: [
          { phrase: 'raced', translation_es: 'competían / corrían' },
          { phrase: 'power outlet', translation_es: 'enchufe' },
        ],
      },
      {
        kind: 'line',
        id: 's12-2',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'They had never spoken a single word—just polite nods before opening their laptops. On Thursday, the café Wi-Fi suddenly went down.',
        textEs:
          'Nunca habían cruzado una palabra: solo saludos educados con la cabeza antes de abrir el portátil. El jueves se cayó el Wi-Fi.',
        vocabHighlights: [
          { phrase: 'nods', translation_es: 'asentimientos con la cabeza' },
          { phrase: 'went down', translation_es: 'se cayó / dejó de funcionar' },
        ],
      },
      {
        kind: 'line',
        id: 's12-3',
        speakerId: 'hannah',
        mood: 'thinking',
        textEn:
          'Ugh, really?! Right before my nine o’clock video call with the product team!',
        textEs:
          '¡Uf, en serio?! ¡Justo antes de mi videollamada de las nueve con el equipo de producto!',
      },
      {
        kind: 'line',
        id: 's12-4',
        speakerId: 'leo',
        mood: 'surprised',
        textEn:
          'Wait… you are not trying to join the "NorthStar App" redesign meeting, are you?',
        textEs:
          'Espera… ¿tú no estarás intentando entrar en la reunión de rediseño de "NorthStar App", verdad?',
        vocabHighlights: [
          { phrase: 'join', translation_es: 'unirse a' },
        ],
      },
      {
        kind: 'quiz',
        id: 's12-q1',
        quizType: 'listening_pick',
        promptEs: 'Escucha a Hannah y elige qué se le cortó justo antes de su llamada:',
        audioLineEn: 'The café Wi-Fi went down right before my nine o’clock call.',
        displayMaskedEn: 'The café Wi-Fi ____ right before my call.',
        speakerId: 'hannah',
        options: ['went down', 'sped up', 'logged in'],
        correctIndex: 0,
        feedbackEs:
          '"Went down" es la forma natural de decir que se cayó la conexión.',
      },
      {
        kind: 'line',
        id: 's12-5',
        speakerId: 'hannah',
        mood: 'surprised',
        textEn:
          'Hold on… I am Hannah_Design! Wait—do not tell me you are @Leo_Dev on Slack?!',
        textEs:
          'Un segundo… ¡soy Hannah_Design! ¡No me digas que tú eres @Leo_Dev en Slack?!',
      },
      {
        kind: 'line',
        id: 's12-6',
        speakerId: 'leo',
        mood: 'laughing',
        textEn:
          'Yes! We have been messaging every morning for two months from three feet away… while fighting over the same outlet!',
        textEs:
          '¡Sí! Llevamos dos meses escribiéndonos cada mañana a un metro de distancia… ¡mientras nos peleábamos por el mismo enchufe!',
        vocabHighlights: [
          { phrase: 'three feet away', translation_es: 'a un metro de distancia' },
        ],
      },
      {
        kind: 'line',
        id: 's12-7',
        speakerId: 'hannah',
        mood: 'laughing',
        textEn:
          'Okay, tomorrow I am bringing a power strip so we can share the corner—and skip the commute!',
        textEs:
          'Vale, ¡mañana traigo una regleta para compartir la esquina y ahorrarnos los mensajes!',
        vocabHighlights: [
          { phrase: 'power strip', translation_es: 'regleta de enchufes' },
        ],
      },
      {
        kind: 'quiz',
        id: 's12-q2',
        quizType: 'comprehension',
        promptEs: '¿Qué descubrieron al hablar por primera vez?',
        options: [
          'Que trabajaban en el mismo equipo remoto desde hacía dos meses.',
          'Que ambos buscaban trabajo en la misma empresa.',
          'Que eran primos lejanos.',
        ],
        correctIndex: 0,
        feedbackEs:
          'Llevaban meses hablando por Slack… ¡sentados a un metro en el mismo café!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'power outlet', es: 'enchufe' },
      { id: 'm2', en: 'went down', es: 'se cayó (red/sistema)' },
      { id: 'm3', en: 'nods', es: 'saludos con la cabeza' },
      { id: 'm4', en: 'join a call', es: 'unirse a una llamada' },
      { id: 'm5', en: 'power strip', es: 'regleta' },
    ],
    shadowingLineEn:
      'We have been messaging for two months from three feet away!',
    shadowingLineEs:
      '¡Llevamos dos meses escribiéndonos a un metro de distancia!',
    shadowingSpeakerId: 'leo',
    reflectionPromptEn:
      'Do you prefer working or studying in a quiet room at home or in a busy café?',
    reflectionPromptEs:
      '¿Prefieres trabajar o estudiar en casa en silencio o en una cafetería con ambiente?',
  },

  // 13. New #22 (Social comedy at a restaurant)
  {
    id: 'famous_last_name',
    category: 'Social',
    cefrLevel: 'B2',
    titleEn: 'The Famous Last Name',
    titleEs: 'El apellido equivocado',
    teaserEs:
      'A Alex le dan la mejor mesa de un restaurante exclusivo sin reserva y platos gratis… pero nadie le explica por qué le miran con tanto miedo.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'host',
    narratorAccent: 'en-GB',
    characters: [
      {
        id: 'alex2',
        name: 'Alex',
        roleTitleEs: 'Comensal desconcertado',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 1.0,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#34D399',
          skinColor: '#FFDBAC',
          hairColor: '#4A3728',
          shirtColor: '#0F766E',
          hairStyle: 'parted',
        },
      },
      {
        id: 'host',
        name: 'Henri',
        roleTitleEs: 'Jefe de sala nervioso',
        accent: 'en-GB',
        kokoroVoiceId: 'kokoro:bm_lewis',
        geminiVoice: 'Charon',
        gender: 'M',
        pitch: 0.95,
        avatar: {
          bgColor: '#312E81',
          accentColor: '#F59E0B',
          skinColor: '#F1C27D',
          hairColor: '#1E293B',
          shirtColor: '#1E1B4B',
          hairStyle: 'short',
          accessory: 'tie',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's13-1',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'Without a reservation, Alex walked into a packed bistro hoping for a single bar stool. When he gave his full name, the host froze.',
        textEs:
          'Sin reserva, Alex entró en un bistró abarrotado esperando un taburete en la barra. Al dar su nombre completo, el encargado se quedó helado.',
        vocabHighlights: [
          { phrase: 'packed', translation_es: 'abarrotado / lleno hasta arriba' },
          { phrase: 'froze', translation_es: 'se quedó helado' },
        ],
      },
      {
        kind: 'line',
        id: 's13-2',
        speakerId: 'host',
        mood: 'surprised',
        textEn:
          'Mr.… Alex Vance?! Right this way, please! Give him our prime window booth—and tell the chef to stop chopping loudly!',
        textEs:
          '¡¿El señor… Alex Vance?! ¡Por aquí, por favor! Dadle la mejor mesa junto a la ventana… ¡y decidle al chef que deje de picar tan fuerte!',
        vocabHighlights: [
          { phrase: 'prime', translation_es: 'privilegiada / de primera' },
          { phrase: 'booth', translation_es: 'mesa reservada / reservado' },
        ],
      },
      {
        kind: 'line',
        id: 's13-3',
        speakerId: 'narrator',
        mood: 'playful',
        textEn:
          'Before Alex could even order, three complimentary starters arrived, and the head chef peeked nervously through the kitchen window.',
        textEs:
          'Antes de que Alex pudiera pedir, llegaron tres entrantes cortesía de la casa y el jefe de cocina asomó nervioso por la ventanilla.',
        vocabHighlights: [
          { phrase: 'complimentary', translation_es: 'gratis / cortesía de la casa' },
          { phrase: 'peeked', translation_es: 'se asomó a escondidas' },
        ],
      },
      {
        kind: 'quiz',
        id: 's13-q1',
        quizType: 'fill_line',
        promptEs: '¿Qué palabra elegante usó el narrador para "cortesía de la casa / gratis"?',
        options: ['complimentary', 'overpriced', 'compulsory'],
        correctIndex: 0,
        feedbackEs:
          '"Complimentary" en hoteles y restaurantes significa gratis / invitación de la casa.',
      },
      {
        kind: 'line',
        id: 's13-4',
        speakerId: 'alex2',
        mood: 'thinking',
        textEn:
          'Look, the soup is phenomenal, truly—but why do three waiters keep watching me take notes on a napkin?',
        textEs:
          'A ver, la sopa está fenomenal, de verdad… ¿pero por qué tres camareros no dejan de mirarme tomar notas en una servilleta?',
      },
      {
        kind: 'line',
        id: 's13-5',
        speakerId: 'host',
        mood: 'surprised',
        textEn:
          'We just admire your column in Sunday Magazine, Mr. Vance! Please have mercy—our pastry chef has a fever tonight.',
        textEs:
          '¡Simplemente admiramos su columna en Sunday Magazine, señor Vance! Tenga piedad… nuestro pastelero tiene fiebre esta noche.',
        vocabHighlights: [
          { phrase: 'have mercy', translation_es: 'tenga piedad' },
        ],
      },
      {
        kind: 'line',
        id: 's13-6',
        speakerId: 'alex2',
        mood: 'laughing',
        textEn:
          'Oh! I get it now—that is the *other* Alex Vance! I teach high-school algebra, and this napkin is actually my grocery list!',
        textEs:
          '¡Ah! ¡Ya lo entiendo… ese es el *otro* Alex Vance! ¡Yo doy álgebra en un instituto y esta servilleta es mi lista de la compra!',
        vocabHighlights: [
          { phrase: 'grocery list', translation_es: 'lista de la compra' },
        ],
      },
      {
        kind: 'line',
        id: 's13-7',
        speakerId: 'narrator',
        mood: 'laughing',
        textEn:
          'Henri nearly fainted with laughter, insisted Alex still skip the bill for the soup, and Alex still left a glowing five-star review online.',
        textEs:
          'Henri casi se desmaya de la risa, insistió en invitar igualmente a la sopa, y Alex dejó aun así una reseña entusiasta de cinco estrellas online.',
        vocabHighlights: [
          { phrase: 'glowing', translation_es: 'entusiasta / elogiosa' },
        ],
      },
      {
        kind: 'quiz',
        id: 's13-q2',
        quizType: 'comprehension',
        promptEs: '¿Por qué trataron a Alex como una celebridad temida?',
        options: [
          'Pensaron que era un famoso crítico gastronómico con su mismo nombre.',
          'Ganó un sorteo del restaurante.',
          'Tenía un primo trabajando en la cocina.',
        ],
        correctIndex: 0,
        feedbackEs:
          '¡Compartía nombre con el crítico culinario más temido de la revista!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'packed', es: 'abarrotado' },
      { id: 'm2', en: 'complimentary', es: 'cortesía de la casa' },
      { id: 'm3', en: 'peeked', es: 'se asomó' },
      { id: 'm4', en: 'have mercy', es: 'tenga piedad' },
      { id: 'm5', en: 'glowing review', es: 'reseña elogiosa' },
    ],
    shadowingLineEn:
      'I teach high-school algebra—this napkin is actually my grocery list!',
    shadowingLineEs:
      '¡Yo doy clase de álgebra; esta servilleta es en realidad mi lista de la compra!',
    shadowingSpeakerId: 'alex2',
    reflectionPromptEn:
      'Have you ever been mistaken for someone else—or shared a famous name?',
    reflectionPromptEs:
      '¿Te han confundido alguna vez con otra persona o tienes un nombre famoso?',
  },

  // 14. New #23 (Karma & travel twist)
  {
    id: 'returned_wallet',
    category: 'Viajes',
    cefrLevel: 'B2',
    titleEn: "The Honest Stranger's Reward",
    titleEs: 'La recompensa del desconocido',
    teaserEs:
      'Maya corre por dos andenes de tren para devolverle la cartera a un pasajero distraído… sin imaginar lo que olvidó en su propio banco.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'maya',
    narratorAccent: 'en-GB',
    characters: [
      {
        id: 'maya',
        name: 'Maya',
        roleTitleEs: 'Pasajera honrada',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_heart',
        geminiVoice: 'Aoede',
        gender: 'F',
        pitch: 1.03,
        avatar: {
          bgColor: '#0F766E',
          accentColor: '#38BDF8',
          skinColor: '#E0AC69',
          hairColor: '#1E293B',
          shirtColor: '#0284C7',
          hairStyle: 'curly',
        },
      },
      {
        id: 'traveler',
        name: 'Oliver',
        roleTitleEs: 'Viajero agradecido',
        accent: 'en-GB',
        kokoroVoiceId: 'kokoro:bm_george',
        geminiVoice: 'Iapetus',
        gender: 'M',
        pitch: 0.96,
        avatar: {
          bgColor: '#1E3A8A',
          accentColor: '#FDE68A',
          skinColor: '#FFDBAC',
          hairColor: '#5C4033',
          shirtColor: '#1E40AF',
          hairStyle: 'parted',
          accessory: 'glasses',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's14-1',
        speakerId: 'narrator',
        mood: 'surprised',
        textEn:
          'As the express train doors beeped at Central Station, Maya spotted a thick leather wallet sitting on the bench beside her.',
        textEs:
          'Mientras pitaban las puertas del tren exprés en la Estación Central, Maya vio una cartera gruesa de cuero olvidada en el banco junto a ella.',
        vocabHighlights: [
          { phrase: 'thick leather wallet', translation_es: 'cartera gruesa de cuero' },
          { phrase: 'bench', translation_es: 'banco' },
        ],
      },
      {
        kind: 'line',
        id: 's14-2',
        speakerId: 'maya',
        mood: 'surprised',
        textEn:
          'Wait—Sir! In the navy coat! You dropped your wallet back at the bench!',
        textEs:
          '¡Espere, señor! ¡El del abrigo azul marino! ¡Se le cayó la cartera en el banco!',
        vocabHighlights: [
          { phrase: 'navy coat', translation_es: 'abrigo azul marino' },
          { phrase: 'dropped', translation_es: 'se le cayó' },
        ],
      },
      {
        kind: 'line',
        id: 's14-3',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Out of breath, she sprinted down the stairs, across two platforms, and handed the wallet through the train window seconds before departure.',
        textEs:
          'Sin aliento, bajó corriendo las escaleras, cruzó dos andenes y entregó la cartera por la ventanilla segundos antes de salir.',
        vocabHighlights: [
          { phrase: 'Out of breath', translation_es: 'Sin aliento / jadeando' },
          { phrase: 'departure', translation_es: 'salida / partida' },
        ],
      },
      {
        kind: 'quiz',
        id: 's14-q1',
        quizType: 'fill_line',
        promptEs: '¿Qué expresión significa "jadeando / sin aliento"?',
        options: ['Out of breath', 'Out of touch', 'Out of stock'],
        correctIndex: 0,
        feedbackEs:
          '"Out of breath" es quedarse sin aliento tras correr o hacer esfuerzo.',
      },
      {
        kind: 'line',
        id: 's14-4',
        speakerId: 'traveler',
        mood: 'happy',
        textEn:
          'Good heavens, my train pass and cash are all in here! Thank you so much—here, please take my umbrella at least, it is pouring!',
        textEs:
          '¡Santo cielo, mi abono de tren y todo el dinero están aquí! Mil gracias… al menos llévate mi paraguas, ¡está diluviando!',
        vocabHighlights: [
          { phrase: 'pouring', translation_es: 'diluviando / lloviendo a cántaros' },
        ],
      },
      {
        kind: 'line',
        id: 's14-5',
        speakerId: 'narrator',
        mood: 'surprised',
        textEn:
          'Feeling like a superhero, Maya strolled back to Platform 1—and froze. Her own bright yellow passport pouch was gone from the bench.',
        textEs:
          'Sintiéndose como una superheroína, Maya regresó tranquila al andén 1… y se quedó helada. Su propia bolsa amarilla con el pasaporte no estaba en el banco.',
        vocabHighlights: [
          { phrase: 'strolled', translation_es: 'paseó tranquila' },
          { phrase: 'pouch', translation_es: 'bolsita / funda' },
        ],
      },
      {
        kind: 'line',
        id: 's14-6',
        speakerId: 'traveler',
        mood: 'laughing',
        textEn:
          'Wait—Miss! Did you drop a bright yellow passport pouch?! When the train delayed one minute, I ran back to find you!',
        textEs:
          '¡Espere, señorita! ¿Se le cayó una bolsita amarilla con pasaporte?! ¡Al retrasarse el tren un minuto volví corriendo a buscarla!',
      },
      {
        kind: 'line',
        id: 's14-7',
        speakerId: 'maya',
        mood: 'laughing',
        textEn:
          'Oh no way! Clearly neither of us should travel without supervision—good thing karma works faster than express trains!',
        textEs:
          '¡No puede ser! Está claro que ninguno de los dos debería viajar sin supervisión… menos mal que el karma va más rápido que el tren exprés.',
      },
      {
        kind: 'quiz',
        id: 's14-q2',
        quizType: 'comprehension',
        promptEs: '¿Cómo cerró el giro final entre Maya y el viajero?',
        options: [
          'Ella perdió su pasaporte para siempre.',
          'Él volvió corriendo porque encontró el pasaporte que ella olvidó en el banco.',
          'Ambos perdieron el último tren del día.',
        ],
        correctIndex: 1,
        feedbackEs:
          'Al ir corriendo a devolver la cartera, ella olvidó su propio pasaporte… ¡y el pasajero se lo devolvió justo a tiempo!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'out of breath', es: 'sin aliento' },
      { id: 'm2', en: 'departure', es: 'salida (viaje)' },
      { id: 'm3', en: 'pouring', es: 'diluviando' },
      { id: 'm4', en: 'strolled', es: 'caminó tranquila' },
      { id: 'm5', en: 'pouch', es: 'funda / bolsita' },
    ],
    shadowingLineEn:
      'Good thing karma works even faster than express trains!',
    shadowingLineEs:
      '¡Menos mal que el karma funciona aún más rápido que los trenes exprés!',
    shadowingSpeakerId: 'maya',
    reflectionPromptEn:
      'Have you ever lost something important while traveling and gotten it back thanks to someone kind?',
    reflectionPromptEs:
      '¿Alguna vez perdiste algo importante de viaje y lo recuperaste gracias a alguien amable?',
  },
];
