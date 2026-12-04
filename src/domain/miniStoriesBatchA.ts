import type { MiniStory } from './miniStoriesTypes';

export const MINI_STORIES_BATCH_A: readonly MiniStory[] = [
  // 1. Approved #3
  {
    id: 'five_star_dinner',
    category: 'Social',
    cefrLevel: 'A2',
    titleEn: 'The Free Five-Star Dinner',
    titleEs: 'La cena de cinco estrellas',
    teaserEs:
      'Clara tiene fama de gran chef entre sus amigos… hasta que intenta ahorrar dinero con un invitado muy exigente.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'clara',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'clara',
        name: 'Clara',
        roleTitleEs: 'Anfitriona con secreto',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_bella',
        geminiVoice: 'Zephyr',
        gender: 'F',
        pitch: 1.04,
        avatar: {
          bgColor: '#312E81',
          accentColor: '#A5B4FC',
          skinColor: '#F1C27D',
          hairColor: '#3B2F2F',
          shirtColor: '#4F46E5',
          hairStyle: 'bob',
        },
      },
      {
        id: 'mark',
        name: 'Mark',
        roleTitleEs: 'Amigo foodie',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 0.98,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#F59E0B',
          skinColor: '#FFDBAC',
          hairColor: '#4A3728',
          shirtColor: '#334155',
          hairStyle: 'short',
          accessory: 'glasses',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's1-1',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Clara was famous among her friends for her gourmet dinner parties, even though she could barely boil water.',
        textEs:
          'Clara era famosa entre sus amigos por sus cenas gourmet, aunque apenas sabía hervir agua.',
        vocabHighlights: [
          { phrase: 'barely', translation_es: 'apenas' },
          { phrase: 'dinner parties', translation_es: 'cenas con invitados' },
        ],
      },
      {
        kind: 'line',
        id: 's1-2',
        speakerId: 'narrator',
        mood: 'playful',
        textEn:
          'Every Friday, she ordered expensive food from a luxury restaurant, hid the takeout boxes, and put everything on fancy plates.',
        textEs:
          'Cada viernes pedía comida cara de un restaurante de lujo, escondía las cajas para llevar y lo ponía todo en platos elegantes.',
        vocabHighlights: [
          { phrase: 'takeout boxes', translation_es: 'cajas de comida para llevar' },
          { phrase: 'fancy plates', translation_es: 'platos elegantes' },
        ],
      },
      {
        kind: 'line',
        id: 's1-3',
        speakerId: 'mark',
        mood: 'happy',
        textEn:
          'Clara, this sauce is incredible! Is it a secret family recipe from Italy?',
        textEs:
          '¡Clara, esta salsa está increíble! ¿Es una receta secreta familiar de Italia?',
        vocabHighlights: [
          { phrase: 'recipe', translation_es: 'receta' },
        ],
      },
      {
        kind: 'line',
        id: 's1-4',
        speakerId: 'clara',
        mood: 'playful',
        textEn:
          'A good chef never shares her secrets, Mark. Just enjoy the magic.',
        textEs:
          'Una buena chef nunca comparte sus secretos, Mark. Tú disfruta de la magia.',
        vocabHighlights: [
          { phrase: 'shares', translation_es: 'comparte' },
        ],
      },
      {
        kind: 'quiz',
        id: 's1-q1',
        quizType: 'comprehension',
        promptEs: '¿Cuál era realmente el "secreto culinario" de Clara?',
        options: [
          'Cocinaba durante horas siguiendo vídeos.',
          'Compraba comida cara hecha y cambiaba los platos.',
          'Mark cocinaba antes de que llegaran los demás.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡Exacto! Pedía comida de lujo a domicilio y escondía los envases.',
      },
      {
        kind: 'line',
        id: 's1-5',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'The next week, Clara wanted to save money, so she bought a two-dollar frozen lasagna from the discount supermarket.',
        textEs:
          'La semana siguiente Clara quiso ahorrar dinero, así que compró una lasaña congelada de dos dólares en el súper barato.',
        vocabHighlights: [
          { phrase: 'save money', translation_es: 'ahorrar dinero' },
          { phrase: 'frozen', translation_es: 'congelada' },
        ],
      },
      {
        kind: 'line',
        id: 's1-6',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'She heated it in the microwave, added one fresh basil leaf on top, and lit two tall candles.',
        textEs:
          'La calentó en el microondas, puso encima una hoja de albahaca fresca y encendió dos velas altas.',
        vocabHighlights: [
          { phrase: 'basil leaf', translation_es: 'hoja de albahaca' },
          { phrase: 'candles', translation_es: 'velas' },
        ],
      },
      {
        kind: 'line',
        id: 's1-7',
        speakerId: 'mark',
        mood: 'surprised',
        textEn:
          'Oh, wow! Clara, this tastes even more authentic than last week. You can really taste the slow cooking!',
        textEs:
          '¡Vaya! Clara, esto sabe aún más auténtico que la semana pasada. ¡De verdad se nota la cocción lenta!',
        vocabHighlights: [
          { phrase: 'tastes', translation_es: 'sabe (de sabor)' },
          { phrase: 'slow cooking', translation_es: 'cocción a fuego lento' },
        ],
      },
      {
        kind: 'quiz',
        id: 's1-q2',
        quizType: 'listening_pick',
        promptEs: 'Escucha a Mark y completa qué dijo que "se nota de verdad":',
        audioLineEn:
          'You can really taste the slow cooking!',
        displayMaskedEn: 'You can really taste the ____!',
        speakerId: 'mark',
        options: ['frozen cheese', 'slow cooking', 'cheap sauce'],
        correctIndex: 1,
        feedbackEs:
          'Mark dijo "the slow cooking"… ¡sin saber que venía del microondas!',
      },
      {
        kind: 'line',
        id: 's1-8',
        speakerId: 'clara',
        mood: 'laughing',
        textEn:
          'Mark, I have to be honest. It came out of a cardboard box five minutes ago. It cost two dollars.',
        textEs:
          'Mark, tengo que ser sincera. Salió de una caja de cartón hace cinco minutos. Costó dos dólares.',
        vocabHighlights: [
          { phrase: 'cardboard box', translation_es: 'caja de cartón' },
        ],
      },
      {
        kind: 'line',
        id: 's1-9',
        speakerId: 'mark',
        mood: 'thinking',
        textEn:
          'Wait… seriously? No wonder it was ready so fast. Well, keep the secret—I still want the recipe for your microwave!',
        textEs:
          '¿Espera… en serio? Con razón estuvo lista tan rápido. Bueno, guarda el secreto… ¡yo sigo queriendo la receta de tu microondas!',
        vocabHighlights: [
          { phrase: 'No wonder', translation_es: 'Con razón / No me extraña' },
        ],
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'barely', es: 'apenas' },
      { id: 'm2', en: 'takeout', es: 'comida para llevar' },
      { id: 'm3', en: 'save money', es: 'ahorrar dinero' },
      { id: 'm4', en: 'recipe', es: 'receta' },
      { id: 'm5', en: 'no wonder', es: 'con razón' },
    ],
    shadowingLineEn: 'A good chef never shares her secrets, Mark.',
    shadowingLineEs: 'Una buena chef nunca comparte sus secretos, Mark.',
    shadowingSpeakerId: 'clara',
    reflectionPromptEn:
      'Have you ever fooled someone—or been fooled—by presentation or price? Answer in 1–2 sentences!',
    reflectionPromptEs:
      '¿Alguna vez engañaste a alguien (o te engañaron) por la presentación o el precio? Responde en inglés.',
    curiousFactEs:
      'Dato curioso real: estudios de neurogastronomía muestran que las personas puntúan exactamente la misma comida o vino mucho más alto cuando creen que cuesta más o lleva una presentación elegante.',
  },

  // 2. Approved #10
  {
    id: 'wrong_suitcase',
    category: 'Viajes',
    cefrLevel: 'A2',
    titleEn: 'The Wrong Suitcase at Gate 12',
    titleEs: 'La maleta equivocada en la puerta 12',
    teaserEs:
      'Dos desconocidos discuten muy serios en el aeropuerto acusándose de haberse cogido la maleta negra… hasta que seguridad las abre.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'sofia',
    narratorAccent: 'en-GB',
    characters: [
      {
        id: 'sofia',
        name: 'Sofia',
        roleTitleEs: 'Pasajera decidida',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_nicole',
        geminiVoice: 'Kore',
        gender: 'F',
        pitch: 1.02,
        avatar: {
          bgColor: '#0F766E',
          accentColor: '#5EEAD4',
          skinColor: '#E0AC69',
          hairColor: '#1E293B',
          shirtColor: '#0D9488',
          hairStyle: 'bun',
        },
      },
      {
        id: 'ethan',
        name: 'Ethan',
        roleTitleEs: 'Viajero cabezota',
        accent: 'en-GB',
        kokoroVoiceId: 'kokoro:bm_lewis',
        geminiVoice: 'Iapetus',
        gender: 'M',
        pitch: 0.96,
        avatar: {
          bgColor: '#1E3A8A',
          accentColor: '#93C5FD',
          skinColor: '#F1C27D',
          hairColor: '#5C4033',
          shirtColor: '#2563EB',
          hairStyle: 'parted',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's2-1',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'At London Heathrow airport, Sofia spotted a black suitcase rolling near Gate 12—right next to a man holding another identical black bag.',
        textEs:
          'En el aeropuerto de Heathrow en Londres, Sofia vio una maleta negra junto a la puerta 12, justo al lado de un hombre con otra idéntica.',
        vocabHighlights: [
          { phrase: 'spotted', translation_es: 'vio / localizó' },
          { phrase: 'suitcase', translation_es: 'maleta' },
        ],
      },
      {
        kind: 'line',
        id: 's2-2',
        speakerId: 'sofia',
        mood: 'surprised',
        textEn:
          'Excuse me! That is my suitcase in your left hand. You grabbed it off the baggage belt by mistake!',
        textEs:
          '¡Disculpa! Esa de tu mano izquierda es mi maleta. ¡La cogiste de la cinta de equipaje por error!',
        vocabHighlights: [
          { phrase: 'grabbed', translation_es: 'agarraste / cogiste' },
          { phrase: 'baggage belt', translation_es: 'cinta de equipaje' },
          { phrase: 'by mistake', translation_es: 'por error' },
        ],
      },
      {
        kind: 'line',
        id: 's2-3',
        speakerId: 'ethan',
        mood: 'playful',
        textEn:
          'Hold on, I think you have got it backward. Look at the handle—this one is mine, and yours is probably still spinning!',
        textEs:
          'Un segundo, creo que es al revés. Mira el asa: esta es mía y la tuya seguro que sigue dando vueltas.',
        vocabHighlights: [
          { phrase: 'Hold on', translation_es: 'Espera un momento' },
          { phrase: 'handle', translation_es: 'asa / mango' },
        ],
      },
      {
        kind: 'line',
        id: 's2-4',
        speakerId: 'sofia',
        mood: 'thinking',
        textEn:
          'No way! Mine has a tiny scratch on the corner. Let us ask the security officer to settle this right now.',
        textEs:
          '¡Ni hablar! La mía tiene un pequeño rasguño en la esquina. Pidámosle al agente de seguridad que lo resuelva ya.',
        vocabHighlights: [
          { phrase: 'scratch', translation_es: 'arañazo / rasguño' },
          { phrase: 'settle this', translation_es: 'resolver esto' },
        ],
      },
      {
        kind: 'quiz',
        id: 's2-q1',
        quizType: 'fill_line',
        promptEs: '¿Qué expresión usó Sofia para decir "por error"?',
        options: ['by mistake', 'on purpose', 'at first'],
        correctIndex: 0,
        feedbackEs:
          '"By mistake" significa exactamente "por error / sin querer".',
      },
      {
        kind: 'line',
        id: 's2-5',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'A calm security officer walked over and asked both of them to unlock the two black suitcases on the bench.',
        textEs:
          'Un agente de seguridad tranquilo se acercó y les pidió a ambos que abrieran las dos maletas negras en el banco.',
        vocabHighlights: [
          { phrase: 'unlock', translation_es: 'abrir / desbloquear' },
        ],
      },
      {
        kind: 'line',
        id: 's2-6',
        speakerId: 'sofia',
        mood: 'surprised',
        textEn:
          'Wait… why is my bag full of bright neon ski socks and a giant inflatable flamingo?!',
        textEs:
          'Espera… ¿por qué mi maleta está llena de calcetines de esquí neón y un flamenco hinchable gigante?!',
        vocabHighlights: [
          { phrase: 'inflatable', translation_es: 'hinchable' },
        ],
      },
      {
        kind: 'line',
        id: 's2-7',
        speakerId: 'ethan',
        mood: 'laughing',
        textEn:
          'And mine has twenty yellow rubber ducks and a wedding dress! Okay… clearly neither of these belongs to us.',
        textEs:
          '¡Y la mía tiene veinte patitos de goma amarillos y un vestido de novia! Vale… está claro que ninguna es nuestra.',
        vocabHighlights: [
          { phrase: 'belongs to', translation_es: 'pertenece a' },
        ],
      },
      {
        kind: 'quiz',
        id: 's2-q2',
        quizType: 'comprehension',
        promptEs: '¿Cuál fue el giro inesperado al abrir las maletas?',
        options: [
          'Cada uno tenía los documentos del otro.',
          'Ninguna de las dos maletas era de ellos.',
          'Ambas estaban completamente vacías.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡Ninguna era suya! Sus maletas reales seguían esperando en la cinta.',
      },
      {
        kind: 'line',
        id: 's2-8',
        speakerId: 'narrator',
        mood: 'laughing',
        textEn:
          'They both burst out laughing, zipped the mystery bags shut, and ran back to Baggage Belt 4—where two lonely black suitcases were still spinning side by side.',
        textEs:
          'Los dos rompieron a reír, cerraron la cremallera de las maletas misteriosas y corrieron de vuelta a la cinta 4, donde dos maletas negras solitarias seguían girando juntas.',
        vocabHighlights: [
          { phrase: 'burst out laughing', translation_es: 'romper a reír' },
          { phrase: 'zipped', translation_es: 'cerraron con cremallera' },
        ],
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'suitcase', es: 'maleta' },
      { id: 'm2', en: 'baggage belt', es: 'cinta de equipaje' },
      { id: 'm3', en: 'by mistake', es: 'por error' },
      { id: 'm4', en: 'belongs to', es: 'pertenece a' },
      { id: 'm5', en: 'burst out laughing', es: 'romper a reír' },
    ],
    shadowingLineEn:
      'Okay, clearly neither of these suitcases belongs to us!',
    shadowingLineEs: 'Vale, ¡está claro que ninguna de estas maletas es nuestra!',
    shadowingSpeakerId: 'ethan',
    reflectionPromptEn:
      'What is the funniest travel mix-up or airport story you have ever had (or heard)?',
    reflectionPromptEs:
      '¿Cuál es la confusión o anécdota de viaje más graciosa que te haya pasado (o hayas oído)?',
  },

  // 3. Approved #16
  {
    id: 'vintage_jacket',
    category: 'Cotidiano',
    cefrLevel: 'B1',
    titleEn: 'The Vintage Jacket Bargain',
    titleEs: 'La ganga de la chaqueta retro',
    teaserEs:
      'Marco presume de regatear como un tiburón para conseguir una chaqueta por \$25… hasta que mete la mano en el bolsillo interior.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'marco',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'marco',
        name: 'Marco',
        roleTitleEs: 'Negociador orgulloso',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_fenrir',
        geminiVoice: 'Achird',
        gender: 'M',
        pitch: 1.0,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#38BDF8',
          skinColor: '#E0AC69',
          hairColor: '#1F2937',
          shirtColor: '#0284C7',
          hairStyle: 'spiky',
        },
      },
      {
        id: 'owner',
        name: 'Lin',
        roleTitleEs: 'Dueña de tienda vintage',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_bella',
        geminiVoice: 'Zephyr',
        gender: 'F',
        pitch: 1.03,
        avatar: {
          bgColor: '#4C1D95',
          accentColor: '#F472B6',
          skinColor: '#F1C27D',
          hairColor: '#1E1B4B',
          shirtColor: '#7C3AED',
          hairStyle: 'bob',
          accessory: 'beret',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's3-1',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'On Saturday morning, Marco walked into a thrift shop and spotted a worn leather jacket hanging right by the door.',
        textEs:
          'El sábado por la mañana, Marco entró en una tienda de segunda mano y vio una chaqueta de cuero gastada colgada junto a la puerta.',
        vocabHighlights: [
          { phrase: 'thrift shop', translation_es: 'tienda de segunda mano' },
          { phrase: 'worn', translation_es: 'gastada / usada' },
        ],
      },
      {
        kind: 'line',
        id: 's3-2',
        speakerId: 'marco',
        mood: 'playful',
        textEn:
          'Eighty dollars? Look closely—this cuff is frayed and the collar is faded. Honestly, twenty-five is generous.',
        textEs:
          '¿Ochenta dólares? Mira bien: este puño está deshilachado y el cuello desgastado. Sinceramente, veinticinco ya es generoso.',
        vocabHighlights: [
          { phrase: 'frayed', translation_es: 'deshilachado' },
          { phrase: 'faded', translation_es: 'decolorado / desgastado' },
        ],
      },
      {
        kind: 'line',
        id: 's3-3',
        speakerId: 'owner',
        mood: 'thinking',
        textEn:
          'Wait, someone only dropped it off an hour ago! Look how well it fits your shoulders—like it was made for you.',
        textEs:
          '¡Oye, si la trajeron hace apenas una hora! Mira lo bien que te queda de hombros… como hecha a tu medida.',
        vocabHighlights: [
          { phrase: 'dropped it off', translation_es: 'la dejó / la entregó' },
          { phrase: 'fits', translation_es: 'te queda (de talla)' },
        ],
      },
      {
        kind: 'line',
        id: 's3-4',
        speakerId: 'marco',
        mood: 'happy',
        textEn:
          'Twenty-five cash, right now, and I take this burden off your rack.',
        textEs:
          'Veinticinco en efectivo ahora mismo y te quito este trasto del perchero.',
        vocabHighlights: [
          { phrase: 'burden', translation_es: 'peso / estorbo' },
          { phrase: 'rack', translation_es: 'perchero' },
        ],
      },
      {
        kind: 'quiz',
        id: 's3-q1',
        quizType: 'comprehension',
        promptEs: '¿Qué detalle le llamó la atención a la vendedora?',
        options: [
          'La chaqueta le quedaba exactamente como hecha a su medida.',
          'Tenía una etiqueta de diseñador italiano.',
          'Marco ya había venido a por ella la semana pasada.',
        ],
        correctIndex: 0,
        feedbackEs:
          'Dijo "like it was made for you" porque le quedaba perfecta de hombros.',
      },
      {
        kind: 'line',
        id: 's3-5',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Smiling like a wall-street shark, Marco paid twenty-five dollars and walked home feeling proud of his bargain.',
        textEs:
          'Sonriendo como un tiburón de las finanzas, Marco pagó veinticinco dólares y volvió a casa orgulloso de su ganga.',
        vocabHighlights: [
          { phrase: 'bargain', translation_es: 'ganga / buen trato' },
        ],
      },
      {
        kind: 'line',
        id: 's3-6',
        speakerId: 'narrator',
        mood: 'surprised',
        textEn:
          'When he put his hand into the inside pocket, he pulled out a dry-cleaning receipt with a familiar name printed at the top.',
        textEs:
          'Al meter la mano en el bolsillo interior, sacó un recibo de tintorería con un nombre muy conocido impreso arriba.',
        vocabHighlights: [
          { phrase: 'dry-cleaning receipt', translation_es: 'ticket de tintorería' },
        ],
      },
      {
        kind: 'line',
        id: 's3-7',
        speakerId: 'marco',
        mood: 'surprised',
        textEn:
          'Hold on… "Marco Silva, Jacket #4"?! Wait… Sara, did you clean out my closet this morning?!',
        textEs:
          'Un segundo… ¿"Marco Silva, Chaqueta nº 4"?! Espera… ¡¿Sara, vaciaste mi armario esta mañana?!',
        vocabHighlights: [
          { phrase: 'clean out', translation_es: 'vaciar / limpiar a fondo' },
        ],
      },
      {
        kind: 'quiz',
        id: 's3-q2',
        quizType: 'listening_pick',
        promptEs: 'Escucha a Marco y elige qué encontró dentro del bolsillo:',
        audioLineEn:
          'He pulled out a dry-cleaning receipt with his own name on it.',
        displayMaskedEn: 'He pulled out a ____ with his own name on it.',
        speakerId: 'narrator',
        options: ['parking ticket', 'dry-cleaning receipt', 'old concert pass'],
        correctIndex: 1,
        feedbackEs:
          '¡Era un ticket de tintorería ("dry-cleaning receipt") con su propio nombre!',
      },
      {
        kind: 'line',
        id: 's3-8',
        speakerId: 'narrator',
        mood: 'laughing',
        textEn:
          'His sister had donated his old jacket that morning—meaning Marco had just spent thirty minutes aggressively bargaining to buy back his own coat.',
        textEs:
          'Su hermana había donado su vieja chaqueta esa mañana: Marco acababa de pasar media hora regateando con fiereza para comprarse su propia ropa.',
        vocabHighlights: [
          { phrase: 'donated', translation_es: 'donado' },
          { phrase: 'bargaining', translation_es: 'regateando' },
        ],
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'thrift shop', es: 'tienda de segunda mano' },
      { id: 'm2', en: 'bargain', es: 'ganga' },
      { id: 'm3', en: 'dropped off', es: 'entregó / dejó' },
      { id: 'm4', en: 'dry-cleaning receipt', es: 'ticket de tintorería' },
      { id: 'm5', en: 'clean out', es: 'vaciar' },
    ],
    shadowingLineEn:
      'Look how well it fits—like it was made for you!',
    shadowingLineEs: 'Mira qué bien te queda, ¡como hecha para ti!',
    shadowingSpeakerId: 'owner',
    reflectionPromptEn:
      'Do you enjoy bargaining in markets, or do you prefer fixed prices? Why?',
    reflectionPromptEs:
      '¿Te gusta regatear en mercadillos o prefieres precios fijos? Cuéntalo en inglés.',
  },

  // 4. Approved #17
  {
    id: 'english_practice_dinner',
    category: 'Social',
    cefrLevel: 'A2',
    titleEn: 'The English Practice Dinner',
    titleEs: 'La cena practicando inglés',
    teaserEs:
      'De viaje en París, dos desconocidos se esfuerzan 40 minutos en conversar en inglés… hasta que llega mal la cuenta.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'elena',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'elena',
        name: 'Elena',
        roleTitleEs: 'Viajera esforzada',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_nicole',
        geminiVoice: 'Aoede',
        gender: 'F',
        pitch: 1.04,
        avatar: {
          bgColor: '#0F172A',
          accentColor: '#34D399',
          skinColor: '#F1C27D',
          hairColor: '#4A3728',
          shirtColor: '#059669',
          hairStyle: 'curly',
        },
      },
      {
        id: 'mateo',
        name: 'Mateo',
        roleTitleEs: 'Comensal vecino',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 0.99,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#FBBF24',
          skinColor: '#E0AC69',
          hairColor: '#1E293B',
          shirtColor: '#D97706',
          hairStyle: 'short',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's4-1',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'During a solo trip to Paris, Elena sat down at a cozy café and started chatting in slow, careful English with the guy at the next table.',
        textEs:
          'Durante un viaje sola a París, Elena se sentó en un café acogedor y empezó a charlar en un inglés lento y cuidadoso con el chico de la mesa de al lado.',
        vocabHighlights: [
          { phrase: 'cozy', translation_es: 'acogedor' },
          { phrase: 'chatting', translation_es: 'charlando' },
        ],
      },
      {
        kind: 'line',
        id: 's4-2',
        speakerId: 'elena',
        mood: 'happy',
        textEn:
          'Your English is really clear! Have you been studying for a long time?',
        textEs:
          '¡Tu inglés es muy claro! ¿Llevas estudiando mucho tiempo?',
        vocabHighlights: [
          { phrase: 'for a long time', translation_es: 'desde hace mucho tiempo' },
        ],
      },
      {
        kind: 'line',
        id: 's4-3',
        speakerId: 'mateo',
        mood: 'thinking',
        textEn:
          'Thank you! Yours too. I am trying to… how do you say… break the ice when I travel alone.',
        textEs:
          '¡Gracias! El tuyo también. Estoy intentando… ¿cómo se dice?… romper el hielo cuando viajo solo.',
        vocabHighlights: [
          { phrase: 'break the ice', translation_es: 'romper el hielo' },
        ],
      },
      {
        kind: 'line',
        id: 's4-4',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'For forty minutes, both of them searched for difficult words, smiled politely, and cheered each other on for practicing abroad.',
        textEs:
          'Durante cuarenta minutos los dos buscaron palabras difíciles, sonrieron con educación y se animaron mutuamente por practicar en el extranjero.',
        vocabHighlights: [
          { phrase: 'cheered each other on', translation_es: 'se animaron mutuamente' },
          { phrase: 'abroad', translation_es: 'en el extranjero' },
        ],
      },
      {
        kind: 'quiz',
        id: 's4-q1',
        quizType: 'fill_line',
        promptEs: '¿Qué modismo usó Mateo para decir "empezar una conversación con un desconocido"?',
        options: ['break the ice', 'miss the boat', 'call it a day'],
        correctIndex: 0,
        feedbackEs:
          '"Break the ice" significa exactamente romper el hielo al conocer a alguien.',
      },
      {
        kind: 'line',
        id: 's4-5',
        speakerId: 'narrator',
        mood: 'surprised',
        textEn:
          'Then the waiter walked over with the bill—charging them twice for the same sparkling water.',
        textEs:
          'Entonces el camarero se acercó con la cuenta, cobrándoles dos veces el mismo agua con gas.',
        vocabHighlights: [
          { phrase: 'bill', translation_es: 'la cuenta' },
          { phrase: 'sparkling water', translation_es: 'agua con gas' },
        ],
      },
      {
        kind: 'line',
        id: 's4-6',
        speakerId: 'mateo',
        mood: 'surprised',
        textEn:
          '¡Ostras, nos han cobrado dos veces el agua! Wait—sorry, I slipped into Spanish!',
        textEs:
          '"¡Ostras, nos han cobrado dos veces el agua!" Perdón, ¡se me escapó el español!',
        vocabHighlights: [
          { phrase: 'slipped into', translation_es: 'cambié sin querer a' },
        ],
      },
      {
        kind: 'line',
        id: 's4-7',
        speakerId: 'elena',
        mood: 'laughing',
        textEn:
          '¿Qué dices? ¡Yo soy de Valencia! No me digas que llevamos cuarenta minutos sufriendo en inglés los dos…',
        textEs:
          '"¿Qué dices? ¡Yo soy de Valencia!" No me digas que llevamos cuarenta minutos sufriendo en inglés los dos…',
      },
      {
        kind: 'quiz',
        id: 's4-q2',
        quizType: 'comprehension',
        promptEs: '¿Por qué se sorprendieron cuando llegó la cuenta?',
        options: [
          'El camarero les regaló el postre.',
          'Ambos reaccionaron en español y descubrieron que eran del mismo país.',
          'Mateo se fue sin pagar.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡Llevaban 40 minutos esforzándose en inglés siendo los dos hispanohablantes!',
      },
      {
        kind: 'line',
        id: 's4-8',
        speakerId: 'mateo',
        mood: 'laughing',
        textEn:
          'Honestly, I do not regret it! Best speaking workout of the week—though let us complain to the waiter in Spanish.',
        textEs:
          'Sinceramente, ¡no me arrepiento! El mejor entrenamiento oral de la semana… aunque reclamémosle al camarero en español.',
        vocabHighlights: [
          { phrase: 'regret', translation_es: 'arrepentirse' },
          { phrase: 'workout', translation_es: 'entrenamiento' },
        ],
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'cozy', es: 'acogedor' },
      { id: 'm2', en: 'break the ice', es: 'romper el hielo' },
      { id: 'm3', en: 'abroad', es: 'en el extranjero' },
      { id: 'm4', en: 'the bill', es: 'la cuenta' },
      { id: 'm5', en: 'regret', es: 'arrepentirse' },
    ],
    shadowingLineEn: 'Best speaking workout of the week, honestly!',
    shadowingLineEs: 'El mejor entrenamiento de speaking de la semana, ¡de verdad!',
    shadowingSpeakerId: 'mateo',
    reflectionPromptEn:
      'When you travel abroad, do you try to speak English with locals or other travelers?',
    reflectionPromptEs:
      'Cuando viajas, ¿sueles lanzarte a hablar inglés con la gente o con otros viajeros?',
  },

  // 5. New #11 (Daily Travel)
  {
    id: 'five_star_ride',
    category: 'Viajes',
    cefrLevel: 'A2',
    titleEn: 'The Five-Star Ride',
    titleEs: 'El viaje de cinco estrellas',
    teaserEs:
      'Diego va tardísimo al aeropuerto, salta al primer coche negro frente al hotel y mete prisa al conductor prometiendo buena propina.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'driver',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'diego',
        name: 'Diego',
        roleTitleEs: 'Viajero con prisa',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 1.03,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#F59E0B',
          skinColor: '#E0AC69',
          hairColor: '#292524',
          shirtColor: '#4F46E5',
          hairStyle: 'short',
        },
      },
      {
        id: 'driver',
        name: 'Arthur',
        roleTitleEs: 'Conductor tranquilo',
        accent: 'en-GB',
        kokoroVoiceId: 'kokoro:bm_george',
        geminiVoice: 'Charon',
        gender: 'M',
        pitch: 0.94,
        avatar: {
          bgColor: '#1E3A8A',
          accentColor: '#93C5FD',
          skinColor: '#F1C27D',
          hairColor: '#64748B',
          shirtColor: '#334155',
          hairStyle: 'parted',
          accessory: 'glasses',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's5-1',
        speakerId: 'narrator',
        mood: 'surprised',
        textEn:
          'Running ten minutes late for his flight, Diego sprinted out of the hotel lobby and jumped into the back seat of a shiny black sedan.',
        textEs:
          'Con diez minutos de retraso para su vuelo, Diego salió corriendo del hotel y saltó al asiento trasero de un sedán negro brillante.',
        vocabHighlights: [
          { phrase: 'running ten minutes late', translation_es: 'llegando 10 minutos tarde' },
          { phrase: 'sprinted', translation_es: 'salió esprintando' },
        ],
      },
      {
        kind: 'line',
        id: 's5-2',
        speakerId: 'diego',
        mood: 'surprised',
        textEn:
          'Terminal 2, please! Step on it—if we make it before boarding closes, I will leave you a huge five-star tip on the app.',
        textEs:
          '¡Terminal 2, por favor! Písale: si llegamos antes de que cierre el embarque, te dejo una propina enorme de cinco estrellas en la app.',
        vocabHighlights: [
          { phrase: 'Step on it', translation_es: 'Písale / Date prisa' },
          { phrase: 'boarding', translation_es: 'el embarque' },
          { phrase: 'tip', translation_es: 'propina' },
        ],
      },
      {
        kind: 'line',
        id: 's5-3',
        speakerId: 'driver',
        mood: 'thinking',
        textEn:
          'Oh… right, Terminal 2. Let me check the traffic. Do you usually cut it this close?',
        textEs:
          'Ah… claro, Terminal 2. Déjame mirar el tráfico. ¿Siempre vas tan justo de tiempo?',
        vocabHighlights: [
          { phrase: 'cut it this close', translation_es: 'ir tan justo de tiempo' },
        ],
      },
      {
        kind: 'quiz',
        id: 's5-q1',
        quizType: 'fill_line',
        promptEs: '¿Qué frase coloquial usó Diego para pedirle que acelerara?',
        options: ['Step on it', 'Take it easy', 'Pull over'],
        correctIndex: 0,
        feedbackEs:
          '"Step on it" (pisar el acelerador) significa "¡dale caña / date prisa!".',
      },
      {
        kind: 'line',
        id: 's5-4',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'The driver took two clever shortcuts, avoided every red light, and pulled up outside Terminal 2 with five minutes to spare.',
        textEs:
          'El conductor tomó dos atajos listos, esquivó todos los semáforos y paró frente a la Terminal 2 con cinco minutos de sobra.',
        vocabHighlights: [
          { phrase: 'shortcuts', translation_es: 'atajos' },
          { phrase: 'with five minutes to spare', translation_es: 'con cinco minutos de sobra' },
        ],
      },
      {
        kind: 'line',
        id: 's5-5',
        speakerId: 'diego',
        mood: 'happy',
        textEn:
          'You are a lifesaver! Wait—my phone says my driver is still waiting outside the hotel. How much do I owe you in cash?',
        textEs:
          '¡Me salvaste la vida! Espera… mi móvil dice que mi conductor sigue esperando fuera del hotel. ¿Cuánto te debo en efectivo?',
        vocabHighlights: [
          { phrase: 'lifesaver', translation_es: 'salvavidas' },
          { phrase: 'owe', translation_es: 'deber (dinero)' },
        ],
      },
      {
        kind: 'line',
        id: 's5-6',
        speakerId: 'driver',
        mood: 'laughing',
        textEn:
          'Nothing at all, young man. I am not an Uber—I was waiting to pick up my wife from the spa, and you looked so panicked I did not have the heart to kick you out!',
        textEs:
          'Nada en absoluto, muchacho. No soy Uber: estaba esperando para recoger a mi mujer del spa, y tenías tanta cara de pánico que no tuve corazón para bajarte.',
        vocabHighlights: [
          { phrase: 'did not have the heart to', translation_es: 'no tuve corazón para' },
          { phrase: 'kick you out', translation_es: 'echarte' },
        ],
      },
      {
        kind: 'quiz',
        id: 's5-q2',
        quizType: 'comprehension',
        promptEs: '¿Por qué el conductor llevó a Diego hasta el aeropuerto?',
        options: [
          'Era un taxista encubierto buscando propina.',
          'Estaba esperando a su mujer y le dio pena verlo tan agobiado.',
          'Se equivocó y pensó que Diego era su primo.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡Vio a Diego con tanta prisa y pánico que decidió hacerle el favor gratis!',
      },
      {
        kind: 'line',
        id: 's5-7',
        speakerId: 'diego',
        mood: 'laughing',
        textEn:
          'Seriously?! Well, please tell your wife she is married to a legend—and cancel my Uber before I lose five stars!',
        textEs:
          '¡¿En serio?! Pues dile a tu mujer que está casada con una leyenda… ¡y cancelo el Uber antes de perder cinco estrellas!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'Step on it', es: 'Date prisa / Písale' },
      { id: 'm2', en: 'shortcut', es: 'atajo' },
      { id: 'm3', en: 'to spare', es: 'de sobra' },
      { id: 'm4', en: 'lifesaver', es: 'salvavidas' },
      { id: 'm5', en: 'owe', es: 'deber (dinero)' },
    ],
    shadowingLineEn:
      'Wait—my phone says my driver is still waiting outside the hotel!',
    shadowingLineEs:
      'Espera, ¡mi teléfono dice que mi conductor sigue esperando fuera del hotel!',
    shadowingSpeakerId: 'diego',
    reflectionPromptEn:
      'Has a total stranger ever helped you out of a stressful moment unexpectedly?',
    reflectionPromptEs:
      '¿Alguna vez un desconocido te echó una mano en un momento de apuro?',
  },

  // 6. New #12 (Easy A1)
  {
    id: 'secret_coffee_discount',
    category: 'Cotidiano',
    cefrLevel: 'A1',
    titleEn: 'The Secret Coffee Discount',
    titleEs: 'El descuento secreto del café',
    teaserEs:
      'Mia siempre paga la mitad en su cafetería favorita cuando va con su amigo Tom… y cree saber exactamente por qué.',
    estimatedMinutes: 2,
    xpReward: 20,
    coverCharacterId: 'mia',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'mia',
        name: 'Mia',
        roleTitleEs: 'Clienta optimista',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:af_nicole',
        geminiVoice: 'Puck',
        gender: 'F',
        pitch: 1.05,
        avatar: {
          bgColor: '#312E81',
          accentColor: '#F472B6',
          skinColor: '#FFDBAC',
          hairColor: '#92400E',
          shirtColor: '#EC4899',
          hairStyle: 'curly',
        },
      },
      {
        id: 'barista',
        name: 'Sam',
        roleTitleEs: 'Barista de turno',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_michael',
        geminiVoice: 'Aoede',
        gender: 'M',
        pitch: 0.98,
        avatar: {
          bgColor: '#064E3B',
          accentColor: '#34D399',
          skinColor: '#E0AC69',
          hairColor: '#1E293B',
          shirtColor: '#10B981',
          hairStyle: 'short',
          accessory: 'apron',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's6-1',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Every Tuesday morning, Mia got coffee with her friend Tom before work—and her latte always cost half price.',
        textEs:
          'Cada martes por la mañana Mia tomaba café con su amigo Tom antes de trabajar, y su latte siempre costaba la mitad.',
        vocabHighlights: [
          { phrase: 'half price', translation_es: 'a mitad de precio' },
        ],
      },
      {
        kind: 'line',
        id: 's6-2',
        speakerId: 'mia',
        mood: 'playful',
        textEn:
          'I think the barista really likes me, Tom. Two dollars for an iced latte? That is definitely VIP treatment!',
        textEs:
          'Creo que le caigo súper bien al barista, Tom. ¿Dos dólares por un latte frío? ¡Eso es trato VIP seguro!',
        vocabHighlights: [
          { phrase: 'treatment', translation_es: 'trato' },
        ],
      },
      {
        kind: 'line',
        id: 's6-3',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'On Friday, Tom was sick, so Mia walked into the café alone and smiled brightly at Sam behind the counter.',
        textEs:
          'El viernes Tom estaba enfermo, así que Mia entró sola a la cafetería y sonrió radiante a Sam tras la barra.',
        vocabHighlights: [
          { phrase: 'alone', translation_es: 'sola' },
          { phrase: 'behind the counter', translation_es: 'detrás del mostrador' },
        ],
      },
      {
        kind: 'line',
        id: 's6-4',
        speakerId: 'barista',
        mood: 'happy',
        textEn:
          'Here is your iced latte! That will be five dollars and fifty cents, please.',
        textEs:
          '¡Aquí tienes tu latte frío! Son cinco dólares con cincuenta, por favor.',
      },
      {
        kind: 'quiz',
        id: 's6-q1',
        quizType: 'listening_pick',
        promptEs: 'Escucha a Sam y elige el precio que le cobró hoy a Mia:',
        audioLineEn: 'That will be five dollars and fifty cents, please.',
        displayMaskedEn: 'That will be ____, please.',
        speakerId: 'barista',
        options: ['two dollars', 'five dollars and fifty cents', 'half price'],
        correctIndex: 1,
        feedbackEs:
          'Hoy pagó el precio completo: $5.50.',
      },
      {
        kind: 'line',
        id: 's6-5',
        speakerId: 'mia',
        mood: 'surprised',
        textEn:
          'Wait… five fifty? Usually you only charge me two dollars! Did you raise the prices?',
        textEs:
          'Espera… ¿cinco cincuenta? ¡Normalmente solo me cobras dos dólares! ¿Subieron los precios?',
        vocabHighlights: [
          { phrase: 'charge', translation_es: 'cobrar' },
          { phrase: 'raise', translation_es: 'subir' },
        ],
      },
      {
        kind: 'line',
        id: 's6-6',
        speakerId: 'barista',
        mood: 'laughing',
        textEn:
          'Oh, no! Look at the "Owner of the Month" photo on the wall. The family discount is only when Tom comes with you—he owns the shop!',
        textEs:
          '¡Oh, no! Mira la foto de "Dueño del mes" en la pared. ¡El descuento familiar es solo cuando viene Tom contigo: él es el dueño del local!',
        vocabHighlights: [
          { phrase: 'owns the shop', translation_es: 'es dueño de la tienda' },
        ],
      },
      {
        kind: 'quiz',
        id: 's6-q2',
        quizType: 'comprehension',
        promptEs: '¿Por qué Mia recibía descuento los martes?',
        options: [
          'Los martes había oferta para todos.',
          'Tom era el dueño de la cafetería y le aplicaban su descuento.',
          'Sam siempre se equivocaba con la caja.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡El trato VIP era por Tom, que era el propio dueño!',
      },
      {
        kind: 'line',
        id: 's6-7',
        speakerId: 'mia',
        mood: 'laughing',
        textEn:
          'Wait… Tom owns this place?! Oh no, I am never telling him I thought you had a crush on me!',
        textEs:
          '¿Espera… Tom es el dueño?! Ay no, ¡jamás le voy a contar que pensaba que yo te gustaba!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'half price', es: 'a mitad de precio' },
      { id: 'm2', en: 'counter', es: 'mostrador / barra' },
      { id: 'm3', en: 'charge', es: 'cobrar' },
      { id: 'm4', en: 'raise prices', es: 'subir los precios' },
      { id: 'm5', en: 'owner', es: 'dueño / propietario' },
    ],
    shadowingLineEn: 'Usually you only charge me two dollars!',
    shadowingLineEs: '¡Normalmente solo me cobras dos dólares!',
    shadowingSpeakerId: 'mia',
    reflectionPromptEn:
      'What is your favorite coffee or morning drink order in English?',
    reflectionPromptEs:
      '¿Cómo pides tu café o bebida favorita por la mañana en inglés?',
  },

  // 7. New #13 (Neighbors & modern life)
  {
    id: 'neighbor_wifi',
    category: 'Cotidiano',
    cefrLevel: 'A2',
    titleEn: "The Neighbor's Free Wi-Fi",
    titleEs: 'El Wi-Fi gratis de la vecina',
    teaserEs:
      'Lucas ve una red llamada "FreeWiFi_AskAt4B" en su edificio nuevo y llama al 4B pensando que es un fallo de seguridad.',
    estimatedMinutes: 3,
    xpReward: 20,
    coverCharacterId: 'mrs_parker',
    narratorAccent: 'en-US',
    characters: [
      {
        id: 'lucas',
        name: 'Lucas',
        roleTitleEs: 'Vecino nuevo',
        accent: 'en-US',
        kokoroVoiceId: 'kokoro:am_fenrir',
        geminiVoice: 'Puck',
        gender: 'M',
        pitch: 1.0,
        avatar: {
          bgColor: '#1E293B',
          accentColor: '#A5B4FC',
          skinColor: '#FFDBAC',
          hairColor: '#3B2F2F',
          shirtColor: '#4338CA',
          hairStyle: 'short',
        },
      },
      {
        id: 'mrs_parker',
        name: 'Mrs. Parker',
        roleTitleEs: 'Vecina del 4B',
        accent: 'en-GB',
        kokoroVoiceId: 'kokoro:bf_isabella',
        geminiVoice: 'Sulafat',
        gender: 'F',
        pitch: 0.98,
        avatar: {
          bgColor: '#4A1D96',
          accentColor: '#FDE68A',
          skinColor: '#F1C27D',
          hairColor: '#CBD5E1',
          shirtColor: '#7C3AED',
          hairStyle: 'bun',
          accessory: 'glasses',
        },
      },
    ],
    steps: [
      {
        kind: 'line',
        id: 's7-1',
        speakerId: 'narrator',
        mood: 'thinking',
        textEn:
          'When Lucas moved into his new apartment, his internet was not installed yet. Then he saw a network named "FreeWiFi_AskAt4B".',
        textEs:
          'Cuando Lucas se mudó a su piso nuevo aún no tenía internet instalado. Entonces vio una red llamada "FreeWiFi_AskAt4B".',
        vocabHighlights: [
          { phrase: 'moved into', translation_es: 'se mudó a' },
          { phrase: 'network', translation_es: 'red (Wi-Fi)' },
        ],
      },
      {
        kind: 'line',
        id: 's7-2',
        speakerId: 'narrator',
        mood: 'happy',
        textEn:
          'Worried it might be a security mistake—or a weird prank—Lucas walked down the hall and knocked on apartment 4B.',
        textEs:
          'Preocupado por si era un error de seguridad o una broma rara, Lucas fue por el pasillo y llamó al piso 4B.',
        vocabHighlights: [
          { phrase: 'prank', translation_es: 'broma' },
          { phrase: 'knocked on', translation_es: 'llamó a (la puerta)' },
        ],
      },
      {
        kind: 'line',
        id: 's7-3',
        speakerId: 'lucas',
        mood: 'thinking',
        textEn:
          'Hi, sorry to bother you! I just moved in upstairs. Is your Wi-Fi router open by accident?',
        textEs:
          '¡Hola, perdón por molestar! Acabo de mudarme arriba. ¿Tiene el router abierto por accidente?',
        vocabHighlights: [
          { phrase: 'sorry to bother you', translation_es: 'perdón por molestar' },
          { phrase: 'by accident', translation_es: 'por accidente' },
        ],
      },
      {
        kind: 'line',
        id: 's7-4',
        speakerId: 'mrs_parker',
        mood: 'playful',
        textEn:
          'No accident at all, dear! Come inside—I just made fresh tea and lemon cookies.',
        textEs:
          '¡Nada de accidente, cielo! Pasa: acabo de preparar té recién hecho y galletas de limón.',
        vocabHighlights: [
          { phrase: 'fresh', translation_es: 'recién hecho' },
        ],
      },
      {
        kind: 'quiz',
        id: 's7-q1',
        quizType: 'fill_line',
        promptEs: '¿Qué frase educada usó Lucas al llamar a la puerta de una desconocida?',
        options: [
          'Sorry to bother you',
          'Step on it',
          'Do not mind me',
        ],
        correctIndex: 0,
        feedbackEs:
          '"Sorry to bother you" ("perdón por molestar") es súper natural y educada.',
      },
      {
        kind: 'line',
        id: 's7-5',
        speakerId: 'mrs_parker',
        mood: 'happy',
        textEn:
          'Nobody in this building ever says hello anymore. Everyone wears headphones! So I changed my Wi-Fi name on purpose.',
        textEs:
          'En este edificio ya nadie saluda nunca. ¡Todo el mundo lleva auriculares! Así que cambié el nombre del Wi-Fi a propósito.',
        vocabHighlights: [
          { phrase: 'on purpose', translation_es: 'a propósito' },
        ],
      },
      {
        kind: 'line',
        id: 's7-6',
        speakerId: 'lucas',
        mood: 'laughing',
        textEn:
          'Wait… so if I want the fast Wi-Fi password, there is a catch?',
        textEs:
          'Espera… entonces si quiero la contraseña del Wi-Fi rápido, ¿hay truco?',
        vocabHighlights: [
          { phrase: 'a catch', translation_es: 'un truco / una condición' },
        ],
      },
      {
        kind: 'line',
        id: 's7-7',
        speakerId: 'mrs_parker',
        mood: 'laughing',
        textEn:
          'Yes! Ten minutes of real conversation and one cookie. Half the fourth floor has already become my friends!',
        textEs:
          '¡Sí! Diez minutos de charla de verdad y una galleta. ¡Medio cuarto piso ya se ha hecho amigo mío!',
      },
      {
        kind: 'quiz',
        id: 's7-q2',
        quizType: 'comprehension',
        promptEs: '¿Por qué la señora Parker puso ese nombre a su Wi-Fi?',
        options: [
          'Para cobrar dinero a los vecinos nuevos.',
          'Para conocer a los vecinos y charlar un rato tomando té.',
          'Porque olvidó cómo poner contraseña.',
        ],
        correctIndex: 1,
        feedbackEs:
          '¡Quería romper el silencio del edificio y hacer amigos tomando té!',
      },
    ],
    matchPairs: [
      { id: 'm1', en: 'move into', es: 'mudarse a' },
      { id: 'm2', en: 'bother', es: 'molestar' },
      { id: 'm3', en: 'by accident', es: 'por accidente' },
      { id: 'm4', en: 'on purpose', es: 'a propósito' },
      { id: 'm5', en: 'a catch', es: 'truco / condición' },
    ],
    shadowingLineEn:
      'Nobody in this building ever says hello anymore, so I changed the name on purpose.',
    shadowingLineEs:
      'Ya nadie saluda en este edificio, así que cambié el nombre a propósito.',
    shadowingSpeakerId: 'mrs_parker',
    reflectionPromptEn:
      'Do you know your neighbors well, or is everyone busy in your building?',
    reflectionPromptEs:
      '¿Conoces bien a tus vecinos o en tu edificio va todo el mundo a lo suyo?',
  },
];
