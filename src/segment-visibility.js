export function segmentRevealUpdates(token) {
  const scene = token?.parent;
  const link = token?.getFlag("ucurifunke", "segment");
  const main = link ? scene?.tokens.get(link.mainId) : token;
  const group = main?.getFlag("ucurifunke", "segmentGroup");
  if (!group || link && group.id !== link.groupId) return [];
  const members = [main, ...(group.parts ?? []).flatMap(part => {
    const member = scene.tokens.get(part.id), attached = member?.getFlag("ucurifunke", "segment");
    return attached?.mainId === main.id && attached.groupId === group.id ? [member] : [];
  })];
  return members.filter(member => member.hidden).map(member => ({ _id: member.id, hidden: false }));
}

export async function revealSegmentGroup(token) {
  const updates = segmentRevealUpdates(token);
  if (updates.length) await token.parent.updateEmbeddedDocuments("Token", updates, { uqSegmentVisibility: true });
}
