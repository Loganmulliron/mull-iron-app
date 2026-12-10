import { Text, type TextStyle } from 'react-native';

type Token = { text: string; bold?: boolean; tbc?: boolean };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /<b>(.*?)<\/b>|\[TBC\*\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) tokens.push({ text: text.slice(last, match.index) });
    if (match[0] === '[TBC*]') tokens.push({ text: '[TBC*]', tbc: true });
    else tokens.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) tokens.push({ text: text.slice(last) });
  return tokens;
}

export function RichText({ text, style }: { text: string; style?: TextStyle }) {
  const tokens = tokenize(text);
  return (
    <Text style={style}>
      {tokens.map((token, index) => (
        <Text
          key={index}
          style={[
            style,
            token.bold ? { fontWeight: '900' } : null,
            token.tbc
              ? { fontWeight: '900', backgroundColor: '#FFE082', color: '#14204A' }
              : null,
          ]}
        >
          {token.text}
        </Text>
      ))}
    </Text>
  );
}
