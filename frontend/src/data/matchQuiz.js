import { BookOpen, CircleDollarSign, Coffee, Dumbbell, Gift, Gem, Lamp, Leaf, Shirt, Sparkles } from 'lucide-react';

export const matchQuestions = [
  {
    title: 'What’s your style?',
    options: [
      { label: 'Understated', icon: Leaf, categories: ['Home & Living', 'Books & Workspace', 'Fashion', 'Apparel & Wardrobe'] },
      { label: 'Sporty', icon: Dumbbell, categories: ['Sports & Outdoors', 'Electronics', 'Everyday Carry & Accessories'] },
      { label: 'A little polished', icon: Sparkles, categories: ['Beauty & Personal Care', 'Fashion', 'Electronics', 'Wellness & Personal Care', 'Apparel & Wardrobe'] },
    ],
  },
  {
    title: 'What are you shopping for?',
    options: [
      { label: 'Everyday use', icon: Coffee, categories: ['Home & Living', 'Beauty & Personal Care', 'Fashion', 'Wellness & Personal Care', 'Apparel & Wardrobe'] },
      { label: 'Work or study', icon: BookOpen, categories: ['Books & Workspace', 'Electronics', 'Everyday Carry & Accessories'] },
      { label: 'Getting out and about', icon: Shirt, categories: ['Sports & Outdoors', 'Fashion', 'Everyday Carry & Accessories', 'Apparel & Wardrobe'] },
      { label: 'A gift', icon: Gift, categories: ['Electronics', 'Beauty & Personal Care', 'Books & Workspace', 'Home & Living', 'Wellness & Personal Care'] },
    ],
  },
  {
    title: 'What’s your budget?',
    options: [
      { label: 'Up to ₹750', icon: CircleDollarSign, minimum: 0, maximum: 750 },
      { label: '₹750–₹2,000', icon: Lamp, minimum: 750, maximum: 2000 },
      { label: '₹2,000 and up', icon: Gem, minimum: 2000, maximum: Infinity },
    ],
  },
];

export function rankMatches(products, [styleAnswer, useAnswer, budgetAnswer]) {
  const style = matchQuestions[0].options[styleAnswer];
  const use = matchQuestions[1].options[useAnswer];
  const { minimum, maximum } = matchQuestions[2].options[budgetAnswer];
  const ranked = products.filter(({ available_stock }) => available_stock > 0).map((product) => ({
    product,
    inBudget: product.price >= minimum && product.price <= maximum,
    score: (style.categories.includes(product.category) ? 2 : 0) + (use.categories.includes(product.category) ? 3 : 0),
  }));

  return ranked.sort((left, right) =>
    Number(right.inBudget) - Number(left.inBudget) ||
    right.score - left.score ||
    (right.product.avg_rating ?? 0) - (left.product.avg_rating ?? 0) ||
    left.product.price - right.product.price ||
    (left.product.id - right.product.id || left.product.sku.localeCompare(right.product.sku))).slice(0, 3);
}
