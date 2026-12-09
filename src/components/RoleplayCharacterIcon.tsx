import { View, StyleSheet } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import type { RoleplayCharacter } from '../domain/roleplayScenarios';
import type { TutorEmotion } from '../domain/types';

interface RoleplayCharacterIconProps {
  character: Pick<RoleplayCharacter, 'name' | 'roleTitleEs' | 'avatar'>;
  size?: number;
  mood?: TutorEmotion;
}

export function RoleplayCharacterIcon({
  character,
  size = 42,
  mood = 'happy',
}: RoleplayCharacterIconProps) {
  const { avatar } = character;
  const isLaughing = mood === 'laughing' || mood === 'playful';
  const isSurprised = mood === 'surprised';
  const isThinking = mood === 'thinking';

  const radius = Math.round(size * 0.34);

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: avatar.bgColor,
          borderColor: `${avatar.accentColor}66`,
        },
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={`rpBg-${character.name.replace(/\W+/g, '')}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={avatar.bgColor} stopOpacity="1" />
            <Stop offset="100%" stopColor={avatar.accentColor} stopOpacity="0.34" />
          </LinearGradient>
        </Defs>
        <Rect x={2} y={2} width={60} height={60} rx={18} fill={avatar.bgColor} />
        <Rect
          x={2}
          y={2}
          width={60}
          height={60}
          rx={18}
          fill={`url(#rpBg-${character.name.replace(/\W+/g, '')})`}
        />
        <Path
          d="M14 14C20 8 44 8 50 14"
          stroke="#FFFFFF"
          strokeWidth={1.6}
          strokeOpacity={0.26}
          strokeLinecap="round"
          fill="none"
        />

        {avatar.hairStyle === 'bob' ? (
          <Path
            d="M15 30C15 17 22 10 32 10C42 10 49 17 49 30V43C49 46 45 47 43 44V34H21V44C19 47 15 46 15 43V30Z"
            fill={avatar.hairColor}
          />
        ) : null}
        {avatar.hairStyle === 'bun' ? (
          <Circle cx={32} cy={10} r={8} fill={avatar.hairColor} />
        ) : null}
        {avatar.hairStyle === 'curly' ? (
          <>
            <Circle cx={18} cy={24} r={7} fill={avatar.hairColor} />
            <Circle cx={46} cy={24} r={7} fill={avatar.hairColor} />
            <Circle cx={22} cy={15} r={8} fill={avatar.hairColor} />
            <Circle cx={42} cy={15} r={8} fill={avatar.hairColor} />
            <Circle cx={32} cy={12} r={9} fill={avatar.hairColor} />
          </>
        ) : null}

        <Path
          d="M11 64C12 51 20 45 32 45C44 45 52 51 53 64H11Z"
          fill={avatar.shirtColor}
        />

        {avatar.accessory === 'tie' ? (
          <Path d="M29 46H35L33.5 60H30.5L29 46Z" fill={avatar.accentColor} />
        ) : null}
        {avatar.accessory === 'apron' ? (
          <Path d="M20 48H44L46 64H18L20 48Z" fill="#0F766E" />
        ) : null}
        {avatar.accessory === 'stethoscope' ? (
          <Path
            d="M22 46C22 54 42 54 42 46"
            stroke="#94A3B8"
            strokeWidth={2.6}
            strokeLinecap="round"
            fill="none"
          />
        ) : null}

        <Rect x={27} y={40} width={10} height={8} rx={4} fill={avatar.skinColor} />
        <Ellipse cx={32} cy={29} rx={14} ry={15.5} fill={avatar.skinColor} />

        {avatar.hairStyle === 'short' ? (
          <Path
            d="M18 26C18 16 24 11 32 11C40 11 46 16 46 26C43 20 38 18 32 18C26 18 21 20 18 26Z"
            fill={avatar.hairColor}
          />
        ) : null}
        {avatar.hairStyle === 'parted' ? (
          <Path
            d="M18 27C18 16 24 11 33 11C41 11 46 16 46 26C42 20 35 17 28 21C24 23 20 24 18 27Z"
            fill={avatar.hairColor}
          />
        ) : null}
        {avatar.hairStyle === 'spiky' ? (
          <Path
            d="M18 25L21 15L26 18L31 10L36 17L42 13L46 25C41 20 37 19 32 19C26 19 22 21 18 25Z"
            fill={avatar.hairColor}
          />
        ) : null}
        {avatar.hairStyle === 'bob' || avatar.hairStyle === 'bun' ? (
          <Path
            d="M18 26C19 16 25 12 32 12C39 12 45 16 46 26C41 20 37 18 32 19C27 18 22 20 18 26Z"
            fill={avatar.hairColor}
          />
        ) : null}

        {avatar.accessory === 'beret' ? (
          <Path
            d="M16 18C18 11 29 7 43 11C47 12 48 16 45 18H16Z"
            fill={avatar.accentColor}
          />
        ) : null}

        {avatar.accessory === 'headset' ? (
          <>
            <Path
              d="M16 28C16 17 23 11 32 11C41 11 48 17 48 28"
              stroke="#94A3B8"
              strokeWidth={2.5}
              strokeLinecap="round"
              fill="none"
            />
            <Rect x={14} y={25} width={4} height={8} rx={2} fill={avatar.accentColor} />
          </>
        ) : null}

        <Circle cx={26.5} cy={29} r={2.3} fill="#0F172A" />
        <Circle cx={25.7} cy={28.2} r={0.8} fill="#FFFFFF" />
        <Circle cx={37.5} cy={29} r={2.3} fill="#0F172A" />
        <Circle cx={36.7} cy={28.2} r={0.8} fill="#FFFFFF" />

        {avatar.accessory === 'glasses' ? (
          <>
            <Circle
              cx={26.5}
              cy={29}
              r={4.5}
              stroke="#0F172A"
              strokeWidth={1.6}
              fill="none"
            />
            <Circle
              cx={37.5}
              cy={29}
              r={4.5}
              stroke="#0F172A"
              strokeWidth={1.6}
              fill="none"
            />
            <Line
              x1={31}
              y1={29}
              x2={33}
              y2={29}
              stroke="#0F172A"
              strokeWidth={1.6}
            />
          </>
        ) : null}

        <Circle cx={22.5} cy={33.5} r={2.2} fill="#F43F5E" opacity={0.22} />
        <Circle cx={41.5} cy={33.5} r={2.2} fill="#F43F5E" opacity={0.22} />

        {isSurprised ? (
          <Circle cx={32} cy={36.5} r={2.5} fill="#7F1D1D" />
        ) : isThinking ? (
          <Line
            x1={28}
            y1={36.5}
            x2={35.5}
            y2={35.8}
            stroke="#0F172A"
            strokeWidth={2}
            strokeLinecap="round"
          />
        ) : isLaughing ? (
          <Path
            d="M26 35C28 40 36 40 38 35H26Z"
            fill="#FFFFFF"
            stroke="#0F172A"
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
        ) : (
          <Path
            d="M27 35.5C29 38.5 35 38.5 37 35.5"
            stroke="#0F172A"
            strokeWidth={2}
            strokeLinecap="round"
            fill="none"
          />
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
