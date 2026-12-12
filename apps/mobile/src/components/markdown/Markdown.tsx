import { Fragment } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useOpenLink } from '../../hooks/useOpenLink';
import { monoFont } from '../../theme/fonts';
import { useColors } from '../../theme/useColors';
import { parseInline, parseMarkdown, type MarkdownBlock } from './parseMarkdown';

const HEADING_SIZES = [20, 18, 16, 15, 15, 15];

const InlineText = ({ text }: { text: string }) => {
  const colors = useColors();
  const openLink = useOpenLink();
  return (
    <>
      {parseInline(text).map((part, index) => {
        if (part.type === 'code') {
          return (
            <Text key={index} style={[styles.inlineCode, { backgroundColor: colors.surfaceHigh, color: colors.textStrong }]}>
              {` ${part.text} `}
            </Text>
          );
        }
        if (part.type === 'bold') {
          return (
            <Text key={index} style={[styles.bold, { color: colors.textStrong }]}>
              <InlineText text={part.text} />
            </Text>
          );
        }
        if (part.type === 'italic') {
          return (
            <Text key={index} style={styles.italic}>
              {part.text}
            </Text>
          );
        }
        if (part.type === 'link') {
          const url = part.url;
          return (
            <Text key={index} style={{ color: colors.accent }} onPress={() => openLink(url)}>
              {part.text}
            </Text>
          );
        }
        return <Fragment key={index}>{part.text}</Fragment>;
      })}
    </>
  );
};

const Block = ({ block }: { block: MarkdownBlock }) => {
  const colors = useColors();
  const body = [styles.body, { color: colors.text }];

  if (block.type === 'code') {
    return (
      <ScrollView
        horizontal
        style={[styles.codeBox, { backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}
        contentContainerStyle={styles.codeContent}
      >
        <Text selectable style={[styles.code, { color: colors.text }]}>
          {block.text}
        </Text>
      </ScrollView>
    );
  }

  if (block.type === 'heading') {
    return (
      <Text selectable style={[styles.heading, { color: colors.textStrong, fontSize: HEADING_SIZES[block.level - 1] }]}>
        <InlineText text={block.text} />
      </Text>
    );
  }

  if (block.type === 'rule') return <View style={[styles.rule, { backgroundColor: colors.border }]} />;

  if (block.type === 'quote') {
    return (
      <View style={[styles.quote, { borderLeftColor: colors.borderStrong }]}>
        <Text selectable style={[...body, { color: colors.textSoft }]}>
          <InlineText text={block.text} />
        </Text>
      </View>
    );
  }

  if (block.type === 'list') {
    return (
      <View style={styles.list}>
        {block.items.map((item, index) => (
          <View key={index} style={[styles.item, { paddingLeft: item.indent * 16 }]}>
            <Text style={[...body, styles.marker, { color: colors.textSoft }, item.ordered && styles.orderedMarker]}>
              {item.marker}
            </Text>
            <Text selectable style={[...body, styles.itemText]}>
              <InlineText text={item.text} />
            </Text>
          </View>
        ))}
      </View>
    );
  }

  if (block.type === 'table') {
    return (
      <ScrollView horizontal style={[styles.table, { borderColor: colors.border }]}>
        <View>
          {block.rows.map((row, rowIndex) => (
            <View
              key={rowIndex}
              style={[
                styles.row,
                rowIndex > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
                rowIndex === 0 && { backgroundColor: colors.surfaceHigh },
              ]}
            >
              {row.map((cell, cellIndex) => (
                <Text
                  key={cellIndex}
                  selectable
                  style={[styles.cell, { color: colors.text }, rowIndex === 0 && styles.bold]}
                >
                  <InlineText text={cell} />
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  return (
    <Text selectable style={body}>
      <InlineText text={block.text} />
    </Text>
  );
};

const Markdown = ({ text }: { text: string }) => (
  <View style={styles.root}>
    {parseMarkdown(text).map((block, index) => (
      <Block key={index} block={block} />
    ))}
  </View>
);

const styles = StyleSheet.create({
  root: { gap: 10 },
  body: { fontSize: 15, lineHeight: 23 },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  inlineCode: { fontFamily: monoFont, fontSize: 13 },
  heading: { fontWeight: '700', lineHeight: 26, marginTop: 4 },
  codeBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  codeContent: { padding: 12 },
  code: { fontFamily: monoFont, fontSize: 13, lineHeight: 19 },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  quote: { borderLeftWidth: 2, paddingLeft: 12 },
  list: { gap: 4 },
  item: { flexDirection: 'row', gap: 8 },
  marker: { minWidth: 12 },
  orderedMarker: { minWidth: 20, fontVariant: ['tabular-nums'] },
  itemText: { flex: 1 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  row: { flexDirection: 'row' },
  cell: { minWidth: 96, maxWidth: 220, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, lineHeight: 20 },
});

export default Markdown;
