import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Card } from '@/components';
import { formatTimestamp } from '@/features/torneos/dates';
import { colors, radii, spacing } from '@/theme';
import { diagnosticLogger, type DiagnosticEvent } from './logger';

/** Displays recent non-sensitive operational events (connectivity, HTTP, SQLite, sync and recovery). */
export function DiagnosticLogPanel() {
  const [events, setEvents] = useState<readonly DiagnosticEvent[]>(() => diagnosticLogger.list());

  useEffect(() => diagnosticLogger.subscribe(() => setEvents(diagnosticLogger.list())), []);

  const visible = events.slice(0, 12);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <AppText variant="section">Registros recientes</AppText>
        {visible.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => diagnosticLogger.clear()} style={styles.clear}>
            <AppText variant="label">Limpiar</AppText>
          </Pressable>
        ) : null}
      </View>

      {visible.length === 0 ? (
        <AppText variant="muted">Sin eventos registrados todavía.</AppText>
      ) : (
        <View style={styles.list}>
          {visible.map((event) => {
            const when = formatTimestamp(event.timestamp) ?? event.timestamp;
            const meta = [
              event.outcome,
              event.status !== undefined ? `HTTP ${event.status}` : null,
              event.code ?? null,
              event.durationMs !== undefined ? `${event.durationMs}ms` : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <View key={event.id} style={styles.row}>
                <AppText style={styles.rowTitle}>
                  [{event.type}] {event.action}
                </AppText>
                <AppText variant="muted" style={styles.rowMeta}>
                  {when} · {meta}
                </AppText>
                {event.detail ? (
                  <AppText variant="muted" style={styles.rowDetail}>
                    {event.detail}
                  </AppText>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clear: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.border },
  list: { gap: spacing.sm },
  row: { paddingTop: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  rowMeta: { fontSize: 12 },
  rowDetail: { fontSize: 12 },
});
