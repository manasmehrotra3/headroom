import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { ExpandIcon } from './icons';
import { M3Expand, M3Pressable } from './motion';
import { colors, font, radius, space, themedStyles, typeface } from './theme';

export function Disclosure({ label, children, initial = false }: { label: string; children: ReactNode; initial?: boolean }) {
  const [open, change] = useState(initial);
  return (
    <View style={{ marginBottom: space.md }}>
      <M3Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => change(!open)}
        style={styles.row} morphRadius={{ rest: open ? radius.md : radius.lg, pressed: radius.sm }}>
        <Text style={styles.label}>{label}</Text>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><ExpandIcon size={22} color={colors.primary} /></View>
      </M3Pressable>
      {open ? <M3Expand style={{ marginTop: space.sm }}>{children}</M3Expand> : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  row: { backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.sm },
  label: { color: colors.onSurface, ...typeface('heading'), fontSize: font.body, flex: 1 },
}));
