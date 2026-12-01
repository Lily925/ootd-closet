// main.html: asks the server's AI (POST /api/recommend) for today's outfit.
// Only text attributes of the clothes are sent; photos stay on this device.
// Requires config.js (at call time), clothes-options.js and rules.js.
window.AiRecommend = (function () {
  // CLAUDE.md: if the AI takes longer than about 8s, use the rules instead.
  const TIMEOUT_MS = 8000;
  const OUTFIT_CATEGORIES = ['top', 'bottom', 'outer', 'dress', 'shoes'];
  const AI_ITEM_REASON = 'AI가 오늘 날씨와 색 조합을 보고 고른 옷이에요.';

  /**
   * The request body: the weather, each item without its photo, and the ids
   * worn in the last 3 days (only those still in the closet).
   */
  function toRequestBody(weather, clothes, recentIds) {
    const items = clothes
      .filter((item) => OUTFIT_CATEGORIES.includes(item.category))
      .map(({ id, name, category, color, thickness, tags }) => ({ id, name, category, color, thickness, tags }));
    const recentlyWornIds = items.filter((item) => recentIds.has(item.id)).map((item) => item.id);
    return JSON.stringify({ weather, items, recentlyWornIds });
  }

  /**
   * Resolves with the server's answer { top, bottom, outer, shoes, reason, invalid },
   * or rejects on an error, a bad answer, or after TIMEOUT_MS.
   */
  async function request(weather, clothes, recentIds = new Set()) {
    const response = await fetch(window.AppConfig.apiUrl('/api/recommend'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: toRequestBody(weather, clothes, recentIds),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(answer.error || `HTTP ${response.status}`);
      // Too many requests: the server's Korean message tells the user how long to wait.
      if (response.status === 429 && answer.error) error.userMessage = answer.error;
      throw error;
    }
    return answer;
  }

  /**
   * Turns the AI's answer into outfit cards. A slot gets a rules.js pick
   * instead when the AI's id was invalid, or when the AI left out a slot that
   * today's weather needs (like a coat on a cold day). Returns
   * { cards, replaced } where `replaced` says whether any slot was filled in.
   */
  function buildCards(answer, clothes, planned) {
    const byId = new Map(clothes.map((item) => [String(item.id), item]));
    const find = (id) => (id === null || id === undefined ? null : byId.get(String(id)) ?? null);
    const invalid = Array.isArray(answer.invalid) ? answer.invalid : [];

    const top = find(answer.top);
    const isDress = top?.category === 'dress';
    // Card slot -> which field of the answer it came from.
    const answerSlot = isDress
      ? { dress: 'top', outer: 'outer', shoes: 'shoes' }
      : { top: 'top', bottom: 'bottom', outer: 'outer', shoes: 'shoes' };

    let replaced = false;
    const cards = Object.entries(answerSlot).map(([slot, field]) => {
      const aiItem = find(answer[field]);
      if (aiItem) {
        return { slot, label: slotLabel(slot), item: aiItem, state: 'ok', reason: AI_ITEM_REASON };
      }

      const aiWantedOne = invalid.includes(field);
      const needed = slot !== 'outer' || planned.rule.outer.need === 'required';
      const rulePick = aiWantedOne || needed ? planned.slots[slot].items[0] ?? null : null;
      if (rulePick) replaced = true;
      return window.OutfitRules.slotCard(planned, slot, rulePick);
    });

    return { cards, replaced };
  }

  function slotLabel(slot) {
    const { CATEGORIES, labelOf } = window.ClothesOptions;
    return labelOf(CATEGORIES, slot);
  }

  return { request, buildCards };
})();
