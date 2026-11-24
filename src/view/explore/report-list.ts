import {
  Location,
  SortKey,
  imgTypeStrDisplayNames,
  ratingDisplayNames,
} from "../../model";
import { ViewModel } from "../../view-model";
import { Attribute, h, t } from "../render";

export class ReportList {
  readonly element: HTMLElement;
  private rows = new Map<string, { link: HTMLAnchorElement; group: HTMLDetailsElement }>();
  private active: { link: HTMLAnchorElement; group: HTMLDetailsElement } | undefined;

  constructor(viewModel: ViewModel, sortKey: SortKey) {
    this.element = h("nav", [new Attribute("class", "report-list"),
      new Attribute("aria-label", "Reports")], []);

    const navigator = viewModel.navigatorViewModel;
    const hashes = new Map(
      Object.entries(navigator.leafNodesByHash[sortKey]).map(([hash, item]) => [item, hash])
    );
    for (const item of navigator.items[sortKey]) {
      const title = sortKey === "sub" ? `Subject ${item.sub}` : imgTypeStrDisplayNames[item.type];
      const group = h("details", [], [h("summary", [], [t(title)])]);
      for (const report of item.childNodes) {
        const hash = hashes.get(report);
        const img = viewModel.model.imgsByHash[hash];
        const label = sortKey === "sub" ? imgTypeStrDisplayNames[img.type] : `Subject ${img.sub}`;
        const metadata = [
          img.task && `Task ${img.task}`,
          img.ses && `Session ${img.ses}`,
          img.run && `Run ${img.run}`,
          img.dir && `Direction ${img.dir}`,
        ].filter(Boolean).join(" · ");

        const loc = new Location("explore");
        loc.sortKey = sortKey;
        loc.hash = hash;

        const status = h("span", [new Attribute("class", "report-rating")], []);
        viewModel.model.ratingPropertiesByHash.get(hash).listen((rating) => {
          status.textContent = rating === "none" ? "Unrated" : ratingDisplayNames[rating];
          status.dataset.rating = rating;
        });
        const link = h("a", [new Attribute("href", loc.toFragmentIdentifier())], [
          h("span", [], [t(label), metadata ? h("small", [], [t(metadata)]) : undefined]),
          status,
        ]);
        this.rows.set(hash, { link, group });
        group.appendChild(link);
      }
      this.element.appendChild(group);
    }
  }

  select(hash: string): void {
    const row = this.rows.get(hash);
    if (!row || row === this.active) {
      return;
    }
    if (this.active) {
      this.active.link.removeAttribute("aria-current");
      if (this.active.group !== row.group) {
        this.active.group.open = false;
      }
    }
    this.active = row;
    row.group.open = true;
    row.link.setAttribute("aria-current", "true");
    if (row.link.isConnected) {
      row.link.scrollIntoView({ block: "nearest" });
    }
  }
}
