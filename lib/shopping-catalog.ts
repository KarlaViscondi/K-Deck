import { roundMoney } from './formatters';
import { normalizeShoppingName } from './shopping';
import type { ShoppingFrequentItem, ShoppingSection, ShoppingUnit } from './types';

export interface CatalogSeedItem {
  name: string;
  section: ShoppingSection;
  default_unit: ShoppingUnit;
}

export const DEFAULT_SHOPPING_CATALOG: readonly CatalogSeedItem[] = [
  // Hortifruti
  { name: 'Banana Prata', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Maçã Fuji', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Laranja Pera', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Limão Taiti', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Mamão Papaia', section: 'Hortifruti', default_unit: 'un' },
  { name: 'Morango', section: 'Hortifruti', default_unit: 'pct' },
  { name: 'Uva sem Semente', section: 'Hortifruti', default_unit: 'pct' },
  { name: 'Abacate', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Tomate', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Cebola', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Alho', section: 'Hortifruti', default_unit: 'pct' },
  { name: 'Batata Inglesa', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Batata Doce', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Cenoura', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Alface Crespa', section: 'Hortifruti', default_unit: 'un' },
  { name: 'Rúcula', section: 'Hortifruti', default_unit: 'un' },
  { name: 'Brócolis', section: 'Hortifruti', default_unit: 'un' },
  { name: 'Abobrinha', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Pimentão', section: 'Hortifruti', default_unit: 'kg' },
  { name: 'Cheiro-Verde', section: 'Hortifruti', default_unit: 'un' },

  // Açougue
  { name: 'Peito de Frango', section: 'Açougue', default_unit: 'kg' },
  { name: 'Filé de Frango (Sassami)', section: 'Açougue', default_unit: 'kg' },
  { name: 'Coxa e Sobrecoxa', section: 'Açougue', default_unit: 'kg' },
  { name: 'Carne Moída (Patinho)', section: 'Açougue', default_unit: 'kg' },
  { name: 'Alcatra', section: 'Açougue', default_unit: 'kg' },
  { name: 'Contrafilé', section: 'Açougue', default_unit: 'kg' },
  { name: 'Linguiça Toscana', section: 'Açougue', default_unit: 'kg' },
  { name: 'Linguiça Calabresa', section: 'Açougue', default_unit: 'pct' },
  { name: 'Bacon', section: 'Açougue', default_unit: 'pct' },
  { name: 'Bisteca Suína', section: 'Açougue', default_unit: 'kg' },
  { name: 'Filé de Tilápia', section: 'Açougue', default_unit: 'pct' },
  { name: 'Presunto Fatiado', section: 'Açougue', default_unit: 'pct' },

  // Laticínios
  { name: 'Leite Integral', section: 'Laticínios', default_unit: 'L' },
  { name: 'Leite Desnatado', section: 'Laticínios', default_unit: 'L' },
  { name: 'Ovos Brancos (12 un)', section: 'Laticínios', default_unit: 'pct' },
  { name: 'Queijo Mussarela', section: 'Laticínios', default_unit: 'pct' },
  { name: 'Queijo Prato', section: 'Laticínios', default_unit: 'pct' },
  { name: 'Requeijão Cremoso', section: 'Laticínios', default_unit: 'un' },
  { name: 'Manteiga com Sal', section: 'Laticínios', default_unit: 'un' },
  { name: 'Margarina', section: 'Laticínios', default_unit: 'un' },
  { name: 'Iogurte Natural', section: 'Laticínios', default_unit: 'un' },
  { name: 'Creme de Leite', section: 'Laticínios', default_unit: 'un' },
  { name: 'Leite Condensado', section: 'Laticínios', default_unit: 'un' },
  { name: 'Cream Cheese', section: 'Laticínios', default_unit: 'un' },

  // Mercearia
  { name: 'Arroz Branco (5kg)', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Feijão Carioca (1kg)', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Feijão Preto (1kg)', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Macarrão Espaguete', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Macarrão Parafuso', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Molho de Tomate', section: 'Mercearia', default_unit: 'un' },
  { name: 'Óleo de Soja', section: 'Mercearia', default_unit: 'un' },
  { name: 'Azeite de Oliva', section: 'Mercearia', default_unit: 'un' },
  { name: 'Açúcar Refinado', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Sal Refinado', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Farinha de Trigo', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Farinha de Mandioca', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Tapioca', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Aveia em Flocos', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Biscoito Cream Cracker', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Biscoito Recheado', section: 'Mercearia', default_unit: 'pct' },
  { name: 'Maionese', section: 'Mercearia', default_unit: 'un' },
  { name: 'Ketchup', section: 'Mercearia', default_unit: 'un' },
  { name: 'Milho Verde em Conserva', section: 'Mercearia', default_unit: 'un' },
  { name: 'Atum em Lata', section: 'Mercearia', default_unit: 'un' },
  { name: 'Chocolate em Barra', section: 'Mercearia', default_unit: 'un' },

  // Padaria
  { name: 'Pão Francês', section: 'Padaria', default_unit: 'kg' },
  { name: 'Pão de Forma', section: 'Padaria', default_unit: 'pct' },
  { name: 'Pão de Forma Integral', section: 'Padaria', default_unit: 'pct' },
  { name: 'Bisnaguinha', section: 'Padaria', default_unit: 'pct' },
  { name: 'Torrada Tradicional', section: 'Padaria', default_unit: 'pct' },
  { name: 'Bolo Pronto', section: 'Padaria', default_unit: 'un' },

  // Bebidas
  { name: 'Café em Pó (500g)', section: 'Bebidas', default_unit: 'pct' },
  { name: 'Água Mineral (1,5L)', section: 'Bebidas', default_unit: 'un' },
  { name: 'Água com Gás', section: 'Bebidas', default_unit: 'un' },
  { name: 'Refrigerante (2L)', section: 'Bebidas', default_unit: 'un' },
  { name: 'Suco de Laranja (1L)', section: 'Bebidas', default_unit: 'L' },
  { name: 'Suco de Uva Integral', section: 'Bebidas', default_unit: 'L' },
  { name: 'Achocolatado em Pó', section: 'Bebidas', default_unit: 'un' },
  { name: 'Chá Mate', section: 'Bebidas', default_unit: 'pct' },

  // Congelados
  { name: 'Batata Palito Congelada', section: 'Congelados', default_unit: 'pct' },
  { name: 'Pão de Queijo Congelado', section: 'Congelados', default_unit: 'pct' },
  { name: 'Lasanha Congelada', section: 'Congelados', default_unit: 'un' },
  { name: 'Pizza Congelada', section: 'Congelados', default_unit: 'un' },
  { name: 'Nuggets de Frango', section: 'Congelados', default_unit: 'pct' },
  { name: 'Sorvete (1,5L)', section: 'Congelados', default_unit: 'un' },
  { name: 'Polpa de Fruta', section: 'Congelados', default_unit: 'pct' },

  // Limpeza
  { name: 'Detergente Líquido', section: 'Limpeza', default_unit: 'un' },
  { name: 'Sabão em Pó', section: 'Limpeza', default_unit: 'pct' },
  { name: 'Sabão Líquido Roupas', section: 'Limpeza', default_unit: 'L' },
  { name: 'Amaciante', section: 'Limpeza', default_unit: 'L' },
  { name: 'Água Sanitária', section: 'Limpeza', default_unit: 'L' },
  { name: 'Desinfetante', section: 'Limpeza', default_unit: 'L' },
  { name: 'Limpador Multiuso', section: 'Limpeza', default_unit: 'un' },
  { name: 'Esponja de Louça', section: 'Limpeza', default_unit: 'pct' },
  { name: 'Saco de Lixo (50L)', section: 'Limpeza', default_unit: 'pct' },
  { name: 'Papel Toalha', section: 'Limpeza', default_unit: 'pct' },
  { name: 'Álcool 70%', section: 'Limpeza', default_unit: 'un' },

  // Higiene
  { name: 'Papel Higiênico (12 un)', section: 'Higiene', default_unit: 'pct' },
  { name: 'Sabonete', section: 'Higiene', default_unit: 'un' },
  { name: 'Shampoo', section: 'Higiene', default_unit: 'un' },
  { name: 'Condicionador', section: 'Higiene', default_unit: 'un' },
  { name: 'Creme Dental', section: 'Higiene', default_unit: 'un' },
  { name: 'Fio Dental', section: 'Higiene', default_unit: 'un' },
  { name: 'Desodorante', section: 'Higiene', default_unit: 'un' },
  { name: 'Absorvente', section: 'Higiene', default_unit: 'pct' },
  { name: 'Algodão', section: 'Higiene', default_unit: 'pct' },
];

export interface ShoppingSuggestion {
  name: string;
  normalizedName: string;
  section: ShoppingSection;
  unit: ShoppingUnit;
  lastPrice: number;
  isFrequent: boolean;
}

export function searchShoppingSuggestions(
  query: string,
  frequentItems: ShoppingFrequentItem[],
  limit = 8
): ShoppingSuggestion[] {
  const normQuery = normalizeShoppingName(query);
  if (!normQuery) return [];

  const results: ShoppingSuggestion[] = [];
  const seen = new Set<string>();

  // 1. Prioriza itens frequentes do usuário (com último preço)
  for (const freq of frequentItems) {
    const norm = freq.normalized_name || normalizeShoppingName(freq.name);
    if (norm.includes(normQuery) && !seen.has(norm)) {
      seen.add(norm);
      results.push({
        name: freq.name,
        normalizedName: norm,
        section: freq.section,
        unit: freq.default_unit,
        lastPrice: freq.last_price,
        isFrequent: true,
      });
    }
  }

  // 2. Completa com o catálogo brasileiro padrão
  for (const item of DEFAULT_SHOPPING_CATALOG) {
    const norm = normalizeShoppingName(item.name);
    if (norm.includes(normQuery) && !seen.has(norm)) {
      seen.add(norm);
      results.push({
        name: item.name,
        normalizedName: norm,
        section: item.section,
        unit: item.default_unit,
        lastPrice: 0,
        isFrequent: false,
      });
    }
  }

  // Ordena prefixos primeiro
  return results
    .sort((a, b) => {
      const aStarts = a.normalizedName.startsWith(normQuery) ? 0 : 1;
      const bStarts = b.normalizedName.startsWith(normQuery) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (a.isFrequent !== b.isFrequent) return a.isFrequent ? -1 : 1;
      return a.name.localeCompare(b.name, 'pt-BR');
    })
    .slice(0, limit);
}

/**
 * Extrai possíveis valores monetários em BRL de texto reconhecido por OCR.
 * Aceita formatos como "R$ 12,99", "12,90", "8.49", "1.299,00".
 */
export function extractPricesFromOcrText(text: string): number[] {
  if (!text) return [];

  const normalized = text
    .replace(/[Oo]/g, '0')
    .replace(/[|l]/g, '1')
    .replace(/\s+/g, ' ');

  const matches = normalized.match(/(?:R\$\s*)?\d{1,4}(?:\.\d{3})*[,.]\d{2}/g) ?? [];
  const unique = new Set<number>();

  for (const raw of matches) {
    const cleaned = raw.replace(/R\$/gi, '').trim();
    const numericStr = cleaned.includes(',')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned;
    const value = roundMoney(Number(numericStr));
    if (Number.isFinite(value) && value > 0 && value < 10000) {
      unique.add(value);
    }
  }

  return Array.from(unique);
}
