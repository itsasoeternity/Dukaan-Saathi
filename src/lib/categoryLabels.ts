/**
 * Expense / income categories are stored in Hinglish (they are data and keep old entries matching).
 * This turns them into a label in the chosen language. Unknown (custom) categories are shown as typed.
 */
import type { Language } from '../types';

const LABELS: Record<string, [english: string, hindi: string]> = {
  'Ghar ka saman': ['Household items', 'घर का सामान'],
  'Khana-peena': ['Food & drinks', 'खाना-पीना'],
  'Bijli/Gas/Paani': ['Electricity / gas / water', 'बिजली / गैस / पानी'],
  'Phone/Internet': ['Phone / internet', 'फ़ोन / इंटरनेट'],
  'Bachche/Padhai': ['Kids / education', 'बच्चे / पढ़ाई'],
  'Dawai/Doctor': ['Medicine / doctor', 'दवाई / डॉक्टर'],
  'Petrol/Travel': ['Fuel / travel', 'पेट्रोल / यात्रा'],
  Kapde: ['Clothes', 'कपड़े'],
  'Tyohar/Gift': ['Festival / gifts', 'त्योहार / गिफ़्ट'],
  'EMI/Loan': ['EMI / loan', 'EMI / लोन'],
  Subscription: ['Subscriptions', 'सब्सक्रिप्शन'],
  Other: ['Other', 'अन्य'],
  Salary: ['Salary', 'सैलरी'],
  'Business se': ['From business', 'बिज़नेस से'],
  'Kiraya mila': ['Rent received', 'किराया मिला'],
  Bonus: ['Bonus', 'बोनस'],
  Byaj: ['Interest', 'ब्याज'],
  'Gift mila': ['Gift received', 'गिफ़्ट मिला'],
  'Kiraya (rent)': ['Rent', 'किराया'],
  Bijli: ['Electricity', 'बिजली'],
  'Staff salary': ['Staff salary', 'स्टाफ़ सैलरी'],
  'Bhada/Transport': ['Freight / transport', 'भाड़ा / ट्रांसपोर्ट'],
  'Packing saman': ['Packing material', 'पैकिंग सामान'],
  Repair: ['Repairs', 'मरम्मत'],
  'Chai-paani': ['Tea & snacks', 'चाय-पानी'],
};

export function categoryLabel(cat: string | undefined, lang: Language): string {
  const c = cat || 'Other';
  const t = LABELS[c];
  if (!t || lang === 'hinglish') return c;
  return lang === 'english' ? t[0] : t[1];
}
