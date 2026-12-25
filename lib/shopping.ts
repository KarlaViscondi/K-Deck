import { roundMoney } from './formatters';
import {
  SHOPPING_SECTIONS,
  type ShoppingFrequentItem,
  type ShoppingItem,
  type ShoppingSection,
} from './types';

export function normalizeShoppingName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

const SECTION_KEYWORDS: Array<{ section: ShoppingSection; keywords: string[] }> = [
  {
    section: 'Hortifruti',
    keywords: [
      'banana', 'maca', 'laranja', 'limao', 'uva', 'mamao', 'melancia', 'melao',
      'abacaxi', 'morango', 'manga', 'pera', 'abacate', 'kiwi', 'goiaba', 'maracuja',
      'tomate', 'cebola', 'alho', 'batata', 'cenoura', 'beterraba', 'abobrinha',
      'chuchu', 'pepino', 'pimentao', 'alface', 'rucula', 'couve', 'espinafre',
      'brocolis', 'repolho', 'cheiro verde', 'coentro', 'salsinha', 'cebolinha',
      'mandioca', 'inhame', 'cara', 'milho verde', 'gengibre', 'limonada', 'fruta', 'verdura', 'legume',
    ],
  },
  {
    section: 'Açougue',
    keywords: [
      'carne', 'frango', 'peito de frango', 'coxa', 'sobrecoxa', 'asa', 'file',
      'alcatra', 'patinho', 'acem', 'musculo', 'costela', 'picanha', 'maminha',
      'contra file', 'carne moida', 'linguica', 'calabresa', 'salsicha', 'bacon',
      'porco', 'bisteca', 'lombo', 'peixe', 'tilapia', 'salmao', 'merluza', 'camarao',
      'hamburguer', 'presunto', 'peito de peru', 'mortadela', 'salame',
    ],
  },
  {
    section: 'Laticínios',
    keywords: [
      'leite', 'queijo', 'mussarela', 'mucarela', 'prato', 'parmesao', 'requeijao',
      'cream cheese', 'manteiga', 'margarina', 'iogurte', 'yogurt', 'danone',
      'creme de leite', 'leite condensado', 'chantilly', 'coalhada', 'ricota',
      'cottage', 'nata', 'ovo', 'ovos',
    ],
  },
  {
    section: 'Padaria',
    keywords: [
      'pao', 'pao frances', 'pao de forma', 'bisnaguinha', 'brioche', 'baguete',
      'bolo', 'torta', 'croissant', 'sonho', 'rosquinha', 'torrada', 'panetone',
      'fermento', 'massa folhada',
    ],
  },
  {
    section: 'Bebidas',
    keywords: [
      'agua', 'agua com gas', 'refrigerante', 'coca', 'guarana', 'pepsi', 'fanta',
      'suco', 'nectar', 'cha', 'mate', 'cafe', 'cappuccino', 'cerveja', 'vinho',
      'energetico', 'isotonico', 'tonica', 'achocolatado', 'toddynho', 'nescau',
    ],
  },
  {
    section: 'Congelados',
    keywords: [
      'sorvete', 'acai', 'lasanha', 'pizza', 'nuggets', 'empanado', 'batata congelada',
      'pao de queijo', 'polpa', 'gelo', 'congelado', 'legumes congelados',
    ],
  },
  {
    section: 'Limpeza',
    keywords: [
      'detergente', 'sabao', 'sabao em po', 'sabao liquido', 'amaciante', 'agua sanitaria',
      'candida', 'qboa', 'desinfetante', 'vejinha', 'veja', 'limpa vidro', 'multiuso',
      'esponja', 'bombril', 'palha de aco', 'saco de lixo', 'papel toalha', 'pano',
      'vassoura', 'rodo', 'alvejante', 'tira manchas', 'inseticida', 'alcool',
    ],
  },
  {
    section: 'Higiene',
    keywords: [
      'sabonete', 'shampoo', 'xampu', 'condicionador', 'creme dental', 'pasta de dente',
      'escova de dente', 'fio dental', 'enxaguante', 'desodorante', 'papel higienico',
      'absorvente', 'fralda', 'lenco umedecido', 'cotonete', 'algodao', 'barbeador',
      'gilete', 'hidratante', 'protetor solar', 'perfume',
    ],
  },
  {
    section: 'Mercearia',
    keywords: [
      'arroz', 'feijao', 'macarrao', 'espaguete', 'farinha', 'fuba', 'polvilho',
      'acucar', 'sal', 'oleo', 'azeite', 'vinagre', 'molho de tomate', 'extrato',
      'ketchup', 'mostarda', 'maionese', 'milho', 'ervilha', 'atum', 'sardinha',
      'biscoito', 'bolacha', 'chocolate', 'bala', 'cereal', 'granola', 'aveia',
      'tempero', 'oregano', 'pimenta', 'caldo', 'pipoca', 'amendoim', 'castanha',
      'geleia', 'mel', 'nutella', 'tapioca', 'cuscuz', 'leite em po', 'miojo',
    ],
  },
];

export function detectShoppingSection(itemName: string): ShoppingSection {
  const normalized = normalizeShoppingName(itemName);
  if (!normalized) return 'Outros';

  for (const group of SECTION_KEYWORDS) {
    for (const kw of group.keywords) {
      // Verifica palavra inteira ou prefixo claro para evitar falsos positivos curtos
      const pattern = new RegExp(`(^|\\s)${kw}(\\s|$)`, 'i');
      if (pattern.test(normalized) || (kw.length >= 5 && normalized.includes(kw))) {
        return group.section;
      }
    }
  }

  return 'Outros';
}

export function isValidShoppingSection(value: string): value is ShoppingSection {
  return (SHOPPING_SECTIONS as readonly string[]).includes(value);
}

export function findMatchingFrequentItem(
  itemName: string,
  frequentItems: ShoppingFrequentItem[]
): ShoppingFrequentItem | null {
  const norm = normalizeShoppingName(itemName);
  if (!norm) return null;
  return (
    frequentItems.find(
      (f) => f.normalized_name === norm || normalizeShoppingName(f.name) === norm
    ) ?? null
  );
}

export interface ShoppingTotals {
  totalItems: number;
  checkedCount: number;
  cartTotal: number;
  listTotal: number;
}

export function calculateShoppingTotals(items: ShoppingItem[]): ShoppingTotals {
  let checkedCount = 0;
  let cartTotal = 0;
  let listTotal = 0;

  for (const item of items) {
    const lineTotal = roundMoney(item.quantity * item.unit_price);
    listTotal += lineTotal;
    if (item.is_checked) {
      checkedCount += 1;
      cartTotal += lineTotal;
    }
  }

  return {
    totalItems: items.length,
    checkedCount,
    cartTotal: roundMoney(cartTotal),
    listTotal: roundMoney(listTotal),
  };
}
