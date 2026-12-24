import { CATEGORIES } from './admin-panel';
import { Category, ChallengeDetails } from './hub.service';

export interface BulkParse {
  challenges: ChallengeDetails[];
  /** One text per line that cannot be read, with its number in the given text. */
  errors: string[];
}

// Read from the end, so a name may hold commas. The category is letters only, which keeps a
// decimal comma ("2,5") apart from the commas between the parts. The optional last part is a
// link only when it starts like one.
const LINE =
  /^(.*[^\s,].*?)\s*,\s*([a-z]+)\s*,\s*(\d+)\s*,\s*(\d+(?:[.,]\d+)?)(?:\s*,\s*(https?:\/\/.*))?$/i;

/**
 * Reads "name, category, points, estimate hours" lines, each with an optional link at the end. Only the form of a line is checked
 * here; the server knows the limits of the values.
 */
export function parseBulk(text: string): BulkParse {
  const result: BulkParse = { challenges: [], errors: [] };
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (!line) {
      return;
    }
    const parts = LINE.exec(line);
    if (!parts) {
      result.errors.push(`Line ${index + 1}: expected name, category, points, estimate hours`);
      return;
    }
    const [, name, typed, points, estimate, link] = parts;
    const category = typed.toUpperCase() as Category;
    if (!CATEGORIES.includes(category)) {
      result.errors.push(`Line ${index + 1}: pick a category: ${CATEGORIES.join(', ')}`);
      return;
    }
    result.challenges.push({
      name,
      category,
      points: Number(points),
      estimateHours: Number(estimate.replace(',', '.')),
      ...(link ? { link } : {}),
    });
  });
  return result;
}
