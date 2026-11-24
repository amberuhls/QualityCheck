import { Rating, RatingProperty } from "../model";
import { Attribute, h } from "./render";

export function reviewProgress(properties: Map<string, RatingProperty>): HTMLParagraphElement {
  const total = properties.size;
  const summary = h("p", [
    new Attribute("class", "review-progress"),
    new Attribute("role", "status"),
  ], []);
  const counts = { none: total, good: 0, uncertain: 0, bad: 0 };
  const update = () => {
    const remaining = counts.none + counts.uncertain;
    summary.textContent =
      `${remaining} of ${total} reports left · ${counts.none} unrated · ${counts.uncertain} to revisit`;
  };
  update();
  for (const property of properties.values()) {
    let previous: Rating = "none";
    property.listen((rating) => {
      if (rating !== previous) {
        counts[previous]--;
        counts[rating]++;
        previous = rating;
        update();
      }
    });
  }
  return summary;
}
