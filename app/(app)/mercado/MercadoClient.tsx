'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { formatBRL, parseMoneyInput, roundMoney } from '@/lib/formatters';
import { getTodayIsoBR } from '@/lib/months';
import {
  calculateShoppingTotals,
  detectShoppingSection,
  findMatchingFrequentItem,
  normalizeShoppingName,
} from '@/lib/shopping';
import { searchShoppingSuggestions, type ShoppingSuggestion } from '@/lib/shopping-catalog';
import {
  SHOPPING_SECTIONS,
  SHOPPING_UNITS,
  type ShoppingFrequentItem,
  type ShoppingItem,
  type ShoppingPaymentTarget,
  type ShoppingSection,
  type ShoppingUnit,
} from '@/lib/types';
import {
  addFromFrequentAction,
  addShoppingItemAction,
  deleteFrequentItemAction,
  deleteShoppingItemAction,
  finalizeShoppingPurchaseAction,
  saveFrequentItemAction,
  seedShoppingCatalogAction,
  toggleShoppingItemAction,
  updateShoppingItemAction,
} from './actions';
import { PriceScannerModal } from './PriceScannerModal';
import styles from './Mercado.module.css';

function sortSectionItems(items: ShoppingItem[]) {
  return [...items].sort((a, b) => {
    if (a.is_checked !== b.is_checked) return a.is_checked ? 1 : -1;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

export function MercadoClient({
  initialItems,
  initialFrequentItems,
  vaAvailableBalance,
}: {
  monthRef: string;
  initialItems: ShoppingItem[];
  initialFrequentItems: ShoppingFrequentItem[];
  vaAvailableBalance: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [items, setItems] = useState<ShoppingItem[]>(initialItems);
  const [frequentItems, setFrequentItems] = useState<ShoppingFrequentItem[]>(initialFrequentItems);
  const [prevInitialItems, setPrevInitialItems] = useState(initialItems);
  const [prevInitialFreq, setPrevInitialFreq] = useState(initialFrequentItems);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const tempIdRef = useRef(0);

  if (initialItems !== prevInitialItems) {
    setPrevInitialItems(initialItems);
    setItems(initialItems);
  }

  if (initialFrequentItems !== prevInitialFreq) {
    setPrevInitialFreq(initialFrequentItems);
    setFrequentItems(initialFrequentItems);
  }

  // Adição rápida + autocomplete
  const [quickName, setQuickName] = useState('');
  const [quickSection, setQuickSection] = useState<ShoppingSection>('Outros');
  const [manualSection, setManualSection] = useState(false);
  const [quickUnit, setQuickUnit] = useState<ShoppingUnit>('un');
  const [quickPrice, setQuickPrice] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  // Texto temporário de preço em edição inline (para permitir digitar "12,90" fluido)
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  // Painel recolhível de frequentes
  const [frequentOpen, setFrequentOpen] = useState(false);

  // Scanner de preço por câmera (para item existente ou para o campo de adição rápida)
  const [scannerTarget, setScannerTarget] = useState<ShoppingItem | null>(null);
  const [quickScannerOpen, setQuickScannerOpen] = useState(false);

  // Modal Finalizar Compra
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutDate, setCheckoutDate] = useState(() => getTodayIsoBR());
  const [checkoutMerchant, setCheckoutMerchant] = useState('Supermercado');
  const [checkoutTarget, setCheckoutTarget] = useState<ShoppingPaymentTarget>('va');
  const [checkoutAmount, setCheckoutAmount] = useState('');

  const totals = useMemo(() => calculateShoppingTotals(items), [items]);
  const vaAfterCart = roundMoney(vaAvailableBalance - totals.cartTotal);

  const vaStatusClass =
    vaAfterCart < 0
      ? styles.statValueDanger
      : vaAvailableBalance > 0 && totals.cartTotal / vaAvailableBalance > 0.85
        ? styles.statValueWarning
        : styles.statValuePositive;

  const matchedFrequent = useMemo(
    () => findMatchingFrequentItem(quickName, frequentItems),
    [quickName, frequentItems]
  );

  const suggestions = useMemo(
    () => searchShoppingSuggestions(quickName, frequentItems, 8),
    [quickName, frequentItems]
  );

  const currentNormalizedNames = useMemo(
    () => new Set(items.map((i) => normalizeShoppingName(i.name))),
    [items]
  );

  const groupedSections = useMemo(() => {
    const map = new Map<ShoppingSection, ShoppingItem[]>();
    for (const sec of SHOPPING_SECTIONS) {
      map.set(sec, []);
    }
    for (const item of items) {
      const list = map.get(item.section) ?? [];
      list.push(item);
      map.set(item.section, list);
    }
    return SHOPPING_SECTIONS.map((sec) => ({
      section: sec,
      items: sortSectionItems(map.get(sec) ?? []),
    })).filter((g) => g.items.length > 0);
  }, [items]);

  function handleQuickNameChange(value: string) {
    setQuickName(value);
    setSuggestionsOpen(Boolean(value.trim()));
    const freq = findMatchingFrequentItem(value, frequentItems);
    if (freq) {
      if (!manualSection) setQuickSection(freq.section);
      setQuickUnit(freq.default_unit);
      if (!quickPrice && freq.last_price > 0) {
        setQuickPrice(freq.last_price.toFixed(2).replace('.', ','));
      }
      return;
    }
    if (!manualSection) {
      setQuickSection(detectShoppingSection(value));
    }
  }

  function addItemOptimistically(payload: {
    name: string;
    section: ShoppingSection;
    unit: ShoppingUnit;
    unit_price: number;
  }) {
    setFeedback(null);
    tempIdRef.current += 1;
    const tempId = `temp-${tempIdRef.current}`;
    const optimisticItem: ShoppingItem = {
      id: tempId,
      user_id: 'optimistic',
      name: payload.name,
      section: payload.section,
      quantity: 1,
      unit: payload.unit,
      unit_price: payload.unit_price,
      is_checked: false,
      notes: '',
    };

    setItems((prev) => [optimisticItem, ...prev]);
    setQuickName('');
    setQuickPrice('');
    setQuickUnit('un');
    setQuickSection('Outros');
    setManualSection(false);
    setSuggestionsOpen(false);

    startTransition(async () => {
      const res = await addShoppingItemAction({
        name: payload.name,
        section: payload.section,
        quantity: 1,
        unit: payload.unit,
        unit_price: payload.unit_price,
      });

      if (!res.ok || !res.item) {
        setItems((prev) => prev.filter((i) => i.id !== tempId));
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao adicionar item.' });
        return;
      }

      setItems((prev) => prev.map((i) => (i.id === tempId ? res.item! : i)));
    });
  }

  function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    const parsedPrice = Math.max(0, parseMoneyInput(quickPrice || 0));
    addItemOptimistically({
      name: trimmed,
      section: quickSection,
      unit: quickUnit,
      unit_price: parsedPrice,
    });
  }

  function handleSelectSuggestion(s: ShoppingSuggestion) {
    addItemOptimistically({
      name: s.name,
      section: s.section,
      unit: s.unit,
      unit_price: s.lastPrice,
    });
  }

  function handleToggleItem(item: ShoppingItem) {
    const nextChecked = !item.is_checked;
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, is_checked: nextChecked } : i))
    );

    startTransition(async () => {
      const res = await toggleShoppingItemAction({ id: item.id, is_checked: nextChecked });
      if (!res.ok) {
        setItems((prev) =>
          prev.map((i) => (i.id === item.id ? { ...i, is_checked: item.is_checked } : i))
        );
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao marcar item.' });
      }
    });
  }

  function handleInlineChange(
    item: ShoppingItem,
    patch: Partial<Pick<ShoppingItem, 'quantity' | 'unit' | 'unit_price'>>,
    commitToServer: boolean
  ) {
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));

    if (!commitToServer) return;

    const merged = { ...item, ...patch };
    if (merged.quantity <= 0 || merged.unit_price < 0) return;

    startTransition(async () => {
      const res = await updateShoppingItemAction({
        id: item.id,
        quantity: merged.quantity,
        unit: merged.unit,
        unit_price: merged.unit_price,
      });
      if (!res.ok) {
        setItems((prev) => prev.map((i) => (i.id === item.id ? item : i)));
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao atualizar item.' });
      }
    });
  }

  function handleDeleteItem(item: ShoppingItem) {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    startTransition(async () => {
      const res = await deleteShoppingItemAction(item.id);
      if (!res.ok) {
        setItems((prev) => [item, ...prev]);
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao excluir item.' });
      }
    });
  }

  function handleAddFromFrequent(freq: ShoppingFrequentItem) {
    tempIdRef.current += 1;
    const tempId = `temp-freq-${tempIdRef.current}`;
    const optimisticItem: ShoppingItem = {
      id: tempId,
      user_id: 'optimistic',
      name: freq.name,
      section: freq.section,
      quantity: 1,
      unit: freq.default_unit,
      unit_price: freq.last_price,
      is_checked: false,
      notes: '',
    };

    setItems((prev) => [optimisticItem, ...prev]);
    startTransition(async () => {
      const res = await addFromFrequentAction(freq.id);
      if (!res.ok || !res.item) {
        setItems((prev) => prev.filter((i) => i.id !== tempId));
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao adicionar frequente.' });
        return;
      }
      setItems((prev) => prev.map((i) => (i.id === tempId ? res.item! : i)));
    });
  }

  function handleSaveToFrequent(item: ShoppingItem) {
    startTransition(async () => {
      const res = await saveFrequentItemAction({
        name: item.name,
        section: item.section,
        default_unit: item.unit,
        last_price: item.unit_price,
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao favoritar item.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Salvo nos frequentes.' });
      }
    });
  }

  function handleSeedCatalog() {
    setFeedback(null);
    startTransition(async () => {
      const res = await seedShoppingCatalogAction();
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao popular catálogo.' });
      } else {
        setFeedback({ type: 'ok', text: res.message ?? 'Catálogo populado!' });
      }
    });
  }

  function handleDeleteFrequent(freq: ShoppingFrequentItem) {
    setFrequentItems((prev) => prev.filter((f) => f.id !== freq.id));
    startTransition(async () => {
      const res = await deleteFrequentItemAction(freq.id);
      if (!res.ok) {
        setFrequentItems((prev) => [freq, ...prev]);
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao remover frequente.' });
      }
    });
  }

  function openCheckout() {
    setFeedback(null);
    setCheckoutDate(getTodayIsoBR());
    setCheckoutAmount(totals.cartTotal > 0 ? totals.cartTotal.toFixed(2).replace('.', ',') : '');
    setCheckoutOpen(true);
  }

  function handleFinalizePurchase(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await finalizeShoppingPurchaseAction({
        purchase_date: checkoutDate,
        merchant: checkoutMerchant,
        payment_target: checkoutTarget,
        total_amount: checkoutAmount,
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erro ao finalizar compra.' });
        return;
      }
      setItems((prev) => prev.filter((i) => !i.is_checked));
      setCheckoutOpen(false);
      setFeedback({ type: 'ok', text: res.message ?? 'Compra finalizada!' });
    });
  }

  return (
    <div className={styles.page}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Lista de Mercado</h1>
          <p className="page-subtitle">
            Monte a lista em casa, preencha ou escaneie os preços no corredor e lance no financeiro.
          </p>
        </div>
      </div>

      {/* Barra fixa de resumo no topo */}
      <section className={styles.stickyBar} aria-label="Resumo do carrinho">
        <div className={styles.stickyStats}>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>No Carrinho</span>
            <strong className={`${styles.statValue} ${styles.statValueAccent} money`}>
              {formatBRL(totals.cartTotal)}
            </strong>
            <span className={styles.statSub}>
              {totals.checkedCount} de {totals.totalItems} marcados
            </span>
          </div>

          <div className={styles.statItem}>
            <span className={styles.statLabel}>Total da Lista</span>
            <strong className={`${styles.statValue} money`}>{formatBRL(totals.listTotal)}</strong>
            <span className={styles.statSub}>{totals.totalItems} item(ns)</span>
          </div>

          <div className={styles.statItem}>
            <span className={styles.statLabel}>Saldo VA (Mês)</span>
            <strong className={`${styles.statValue} ${vaStatusClass} money`}>
              {formatBRL(vaAvailableBalance)}
            </strong>
            <span className={styles.statSub}>
              {vaAfterCart >= 0
                ? `Sobra ${formatBRL(vaAfterCart)}`
                : `Passa ${formatBRL(Math.abs(vaAfterCart))}`}
            </span>
          </div>
        </div>

        <div className={styles.stickyActions}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCheckout}
            disabled={totals.checkedCount === 0 || isPending}
          >
            <ShoppingBag size={16} />
            Finalizar Compra ({totals.checkedCount})
          </button>
        </div>
      </section>

      {feedback && (
        <div className={`alert ${feedback.type === 'ok' ? 'alert-positive' : 'alert-danger'}`}>
          {feedback.text}
        </div>
      )}

      {/* Adição rápida com Autocomplete */}
      <form onSubmit={handleQuickAdd} className={styles.quickAddCard}>
        <div className={styles.quickAddRow}>
          <div className={`${styles.autocompleteWrap} ${styles.quickAddName}`}>
            <input
              type="text"
              className="input"
              placeholder="Adicionar item (digite para autocompletar)..."
              value={quickName}
              onChange={(e) => handleQuickNameChange(e.target.value)}
              onFocus={() => {
                if (quickName.trim()) setSuggestionsOpen(true);
              }}
              onBlur={() => {
                // Pequeno delay para permitir clique na sugestão antes de fechar
                setTimeout(() => setSuggestionsOpen(false), 160);
              }}
              required
            />

            {suggestionsOpen && suggestions.length > 0 && (
              <div className={styles.autocompleteList} role="listbox">
                {suggestions.map((s) => (
                  <button
                    key={s.normalizedName}
                    type="button"
                    className={styles.autocompleteItem}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleSelectSuggestion(s);
                    }}
                  >
                    <span className={styles.autocompleteMain}>{s.name}</span>
                    <span className={styles.autocompleteMeta}>
                      {s.section}
                      {s.lastPrice > 0 ? ` · ${formatBRL(s.lastPrice)}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <select
            className="select"
            aria-label="Seção do mercado"
            value={quickSection}
            onChange={(e) => {
              setManualSection(true);
              setQuickSection(e.target.value as ShoppingSection);
            }}
          >
            {SHOPPING_SECTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Unidade"
            value={quickUnit}
            onChange={(e) => setQuickUnit(e.target.value as ShoppingUnit)}
          >
            {SHOPPING_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <button type="submit" className={`btn btn-primary ${styles.quickAddSubmit}`}>
            <Plus size={16} />
            Adicionar
          </button>
        </div>

        <div className={styles.quickAddMeta}>
          <span className={styles.frequentHint}>
            <Sparkles size={14} />
            {matchedFrequent
              ? `Item frequente · Último preço: ${formatBRL(matchedFrequent.last_price)}`
              : `Seção sugerida: ${quickSection} (preço opcional até chegar no mercado)`}
          </span>

          <div className={styles.itemInlineRow}>
            <label htmlFor="quick-price-input">Preço (opcional):</label>
            <input
              id="quick-price-input"
              type="text"
              inputMode="decimal"
              className={`${styles.inlineInput} ${styles.inlinePrice}`}
              placeholder="R$ 0,00"
              value={quickPrice}
              onChange={(e) => setQuickPrice(e.target.value)}
            />
            <button
              type="button"
              className={styles.scanItemBtn}
              onClick={() => setQuickScannerOpen(true)}
              title="Ler preço da etiqueta com a câmera"
            >
              <Camera size={15} />
              <span>Ler preço</span>
            </button>
          </div>
        </div>
      </form>

      <div className={styles.mainGrid}>
        {/* Lista agrupada por seção */}
        <div className={styles.listColumn}>
          {groupedSections.length === 0 ? (
            <div className={styles.emptyState}>
              <ShoppingCart size={28} />
              <strong>Sua lista de mercado está vazia.</strong>
              <span>
                Digite um item acima (com autocomplete) ou adicione pelos Itens Frequentes.
              </span>
            </div>
          ) : (
            groupedSections.map(({ section, items: sectionItems }) => {
              const checkedInSec = sectionItems.filter((i) => i.is_checked).length;
              const sectionTotal = sectionItems.reduce(
                (acc, i) => acc + roundMoney(i.quantity * i.unit_price),
                0
              );

              return (
                <section key={section} className={styles.sectionCard}>
                  <header className={styles.sectionHeader}>
                    <div className={styles.sectionTitle}>
                      <span>{section}</span>
                      <span className={styles.sectionCount}>
                        {checkedInSec}/{sectionItems.length}
                      </span>
                    </div>
                    <span className={`${styles.sectionSubtotal} money`}>
                      {formatBRL(sectionTotal)}
                    </span>
                  </header>

                  <div className={styles.itemList}>
                    {sectionItems.map((item) => {
                      const lineTotal = roundMoney(item.quantity * item.unit_price);
                      const isSavedFrequent = frequentItems.some(
                        (f) => f.normalized_name === normalizeShoppingName(item.name)
                      );
                      const priceDisplay =
                        priceDrafts[item.id] !== undefined
                          ? priceDrafts[item.id]
                          : item.unit_price > 0
                            ? item.unit_price.toFixed(2).replace('.', ',')
                            : '';

                      return (
                        <div
                          key={item.id}
                          className={`${styles.itemRow} ${
                            item.is_checked ? styles.itemRowChecked : ''
                          }`}
                        >
                          <div className={styles.itemLeft}>
                            <button
                              type="button"
                              className={`${styles.checkButton} ${
                                item.is_checked ? styles.checkButtonActive : ''
                              }`}
                              onClick={() => handleToggleItem(item)}
                              aria-label={
                                item.is_checked
                                  ? `Desmarcar ${item.name}`
                                  : `Marcar ${item.name} no carrinho`
                              }
                              aria-pressed={item.is_checked}
                            >
                              <Check size={20} strokeWidth={3} />
                            </button>

                            <div className={styles.itemMain}>
                              <span
                                className={`${styles.itemName} ${
                                  item.is_checked ? styles.itemNameChecked : ''
                                }`}
                              >
                                {item.name}
                              </span>

                              <div className={styles.itemInlineRow}>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  aria-label={`Quantidade de ${item.name}`}
                                  className={`${styles.inlineInput} ${styles.inlineQty}`}
                                  value={item.quantity}
                                  onChange={(e) => {
                                    const qty = Math.max(0.01, Number(e.target.value) || 0.01);
                                    handleInlineChange(item, { quantity: qty }, false);
                                  }}
                                  onBlur={(e) => {
                                    const qty = Math.max(0.01, Number(e.target.value) || 0.01);
                                    handleInlineChange(item, { quantity: qty }, true);
                                  }}
                                />

                                <select
                                  aria-label={`Unidade de ${item.name}`}
                                  className={`${styles.inlineInput} ${styles.inlineUnit}`}
                                  value={item.unit}
                                  onChange={(e) =>
                                    handleInlineChange(
                                      item,
                                      { unit: e.target.value as ShoppingUnit },
                                      true
                                    )
                                  }
                                >
                                  {SHOPPING_UNITS.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                </select>

                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="R$ 0,00"
                                  aria-label={`Preço unitário de ${item.name}`}
                                  className={`${styles.inlineInput} ${styles.inlinePrice}`}
                                  value={priceDisplay}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setPriceDrafts((prev) => ({ ...prev, [item.id]: raw }));
                                    const parsed = Math.max(0, parseMoneyInput(raw || 0));
                                    handleInlineChange(item, { unit_price: parsed }, false);
                                  }}
                                  onBlur={(e) => {
                                    const raw = e.target.value;
                                    const parsed = Math.max(0, parseMoneyInput(raw || 0));
                                    setPriceDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[item.id];
                                      return next;
                                    });
                                    handleInlineChange(item, { unit_price: parsed }, true);
                                  }}
                                />

                                <button
                                  type="button"
                                  className={styles.scanItemBtn}
                                  title="Escanear preço com a câmera"
                                  aria-label={`Escanear preço de ${item.name}`}
                                  onClick={() => setScannerTarget(item)}
                                >
                                  <Camera size={15} />
                                  <span>Ler</span>
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className={styles.itemRight}>
                            <strong className={`${styles.itemLineTotal} money`}>
                              {formatBRL(lineTotal)}
                            </strong>

                            {!isSavedFrequent && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                title="Salvar nos itens frequentes"
                                aria-label={`Salvar ${item.name} nos frequentes`}
                                onClick={() => handleSaveToFrequent(item)}
                              >
                                <Star size={15} />
                              </button>
                            )}

                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="Remover item"
                              aria-label={`Remover ${item.name}`}
                              onClick={() => handleDeleteItem(item)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Painel recolhível Itens Frequentes */}
        <aside className={styles.frequentColumn}>
          <div className={styles.frequentPanel}>
            <button
              type="button"
              className={styles.frequentHeader}
              onClick={() => setFrequentOpen((prev) => !prev)}
              aria-expanded={frequentOpen}
            >
              <span className={styles.frequentHeaderLeft}>
                <Star size={16} />
                Itens Frequentes ({frequentItems.length})
              </span>
              {frequentOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {frequentOpen && (
              <div className={styles.frequentBody}>
                <div className={styles.seedRow}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleSeedCatalog}
                    disabled={isPending}
                  >
                    <Sparkles size={14} />
                    Popular catálogo básico (+100 itens)
                  </button>
                </div>

                {frequentItems.length === 0 ? (
                  <p className={styles.frequentItemMeta}>
                    Clique acima para popular os itens mais comuns de supermercado ou finalize uma
                    compra para salvar automaticamente.
                  </p>
                ) : (
                  frequentItems.map((freq) => {
                    const alreadyInList = currentNormalizedNames.has(freq.normalized_name);
                    return (
                      <div
                        key={freq.id}
                        className={`${styles.frequentItemRow} ${
                          alreadyInList ? styles.frequentItemInList : ''
                        }`}
                      >
                        <div className={styles.frequentItemInfo}>
                          <span className={styles.frequentItemName}>{freq.name}</span>
                          <span className={styles.frequentItemMeta}>
                            {freq.section} · {formatBRL(freq.last_price)}/{freq.default_unit}
                            {freq.times_bought > 0 ? ` · ${freq.times_bought}x` : ''}
                          </span>
                        </div>

                        <div className={styles.frequentItemActions}>
                          {alreadyInList && <Badge variant="accent">Na lista</Badge>}
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => handleAddFromFrequent(freq)}
                            title={`Adicionar ${freq.name}`}
                          >
                            <Plus size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => handleDeleteFrequent(freq)}
                            title={`Remover ${freq.name} dos frequentes`}
                            aria-label={`Remover ${freq.name} dos frequentes`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Modal Leitor de Preço por Câmera (Item da Lista ou Adição Rápida) */}
      <PriceScannerModal
        open={Boolean(scannerTarget) || quickScannerOpen}
        itemName={scannerTarget?.name ?? (quickName.trim() || 'Novo item')}
        onClose={() => {
          setScannerTarget(null);
          setQuickScannerOpen(false);
        }}
        onSelectPrice={(price) => {
          if (quickScannerOpen) {
            setQuickPrice(price.toFixed(2).replace('.', ','));
            setQuickScannerOpen(false);
            return;
          }
          if (!scannerTarget) return;
          setPriceDrafts((prev) => {
            const next = { ...prev };
            delete next[scannerTarget.id];
            return next;
          });
          handleInlineChange(scannerTarget, { unit_price: price }, true);
        }}
      />

      {/* Modal Finalizar Compra */}
      <Modal
        open={checkoutOpen}
        title="Finalizar Compra no Mercado"
        onClose={() => setCheckoutOpen(false)}
      >
        <form onSubmit={handleFinalizePurchase} className={styles.modalForm}>
          <div className="field">
            <label>Onde deseja lançar esta compra?</label>
            <div className={styles.targetGrid}>
              <button
                type="button"
                className={`${styles.targetOption} ${
                  checkoutTarget === 'va' ? styles.targetOptionActive : ''
                }`}
                onClick={() => setCheckoutTarget('va')}
              >
                <span className={styles.targetOptionTitle}>Vale Alimentação</span>
                <span className={styles.targetOptionSub}>
                  Saldo atual: {formatBRL(vaAvailableBalance)}
                </span>
              </button>

              <button
                type="button"
                className={`${styles.targetOption} ${
                  checkoutTarget === 'debit' ? styles.targetOptionActive : ''
                }`}
                onClick={() => setCheckoutTarget('debit')}
              >
                <span className={styles.targetOptionTitle}>Conta / Débito</span>
                <span className={styles.targetOptionSub}>Saída na conta Nubank</span>
              </button>

              <button
                type="button"
                className={`${styles.targetOption} ${
                  checkoutTarget === 'credit' ? styles.targetOptionActive : ''
                }`}
                onClick={() => setCheckoutTarget('credit')}
              >
                <span className={styles.targetOptionTitle}>Cartão de Crédito</span>
                <span className={styles.targetOptionSub}>Gasto próprio na fatura</span>
              </button>

              <button
                type="button"
                className={`${styles.targetOption} ${
                  checkoutTarget === 'clear_only' ? styles.targetOptionActive : ''
                }`}
                onClick={() => setCheckoutTarget('clear_only')}
              >
                <span className={styles.targetOptionTitle}>Apenas limpar marcados</span>
                <span className={styles.targetOptionSub}>Sem lançar no financeiro</span>
              </button>
            </div>
          </div>

          {checkoutTarget !== 'clear_only' && (
            <>
              <div className="field">
                <label htmlFor="checkout-merchant">Estabelecimento</label>
                <input
                  id="checkout-merchant"
                  type="text"
                  className="input"
                  placeholder="Ex: Supermercado Savegnago"
                  value={checkoutMerchant}
                  onChange={(e) => setCheckoutMerchant(e.target.value)}
                  required
                />
              </div>

              <div className={styles.twoCols}>
                <div className="field">
                  <label htmlFor="checkout-date">Data da compra</label>
                  <input
                    id="checkout-date"
                    type="date"
                    className="input"
                    value={checkoutDate}
                    onChange={(e) => setCheckoutDate(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="checkout-amount">Total no carrinho (R$)</label>
                  <input
                    id="checkout-amount"
                    type="text"
                    inputMode="decimal"
                    className="input"
                    placeholder="0,00"
                    value={checkoutAmount}
                    onChange={(e) => setCheckoutAmount(e.target.value)}
                    required
                  />
                </div>
              </div>
            </>
          )}

          <div className="alert alert-info">
            Serão removidos apenas os <strong>{totals.checkedCount} itens marcados</strong> e seus
            últimos preços serão salvos em <strong>Itens Frequentes</strong>. Itens desmarcados
            continuam na lista.
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className="btn" onClick={() => setCheckoutOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              {isPending ? 'Finalizando...' : 'Confirmar e finalizar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
