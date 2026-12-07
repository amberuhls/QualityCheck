import { ViewModel } from "../view-model";
import { Location, Img, SortKey, entities } from "../model";

import { RatingButtonGroup } from "./rating";
import { PointFactory } from "./point";
import { Attribute, h, t } from "./render";

export class Zoom extends HTMLElement {
  static define(): void {
    customElements.define("qc-zoom", this);
  }

  viewModel: ViewModel;

  imgsByHash: { [key: string]: Img };
  pointsByHash: { [key: string]: HTMLElement } = {};

  imgElement: HTMLImageElement;
  private viewport: HTMLElement;
  private zoomLevel: HTMLElement;
  private queueStatus: HTMLElement;
  private reportHash: string | null = null;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private drag: { pointer: number; x: number; y: number } | null = null;

  pointContainer: HTMLElement;
  ratingButtonGroup: RatingButtonGroup;

  sortKey: SortKey | null = null;

  constructor(viewModel: ViewModel) {
    super();

    this.viewModel = viewModel;

    this.imgsByHash = viewModel.model.imgsByHash;

    const factory = new PointFactory([...entities]);
    for (const img of Object.values(this.imgsByHash)) {
      this.pointsByHash[img.hash] = factory.create(img);
      this.pointsByHash[img.hash].classList.add("active");
    }

    this.imgElement = h("img", [new Attribute("draggable", "false")], []);
    this.viewport = h("div", [
      new Attribute("class", "container"),
      new Attribute("aria-label", "Report image. Scroll to zoom and drag to pan."),
    ], [this.imgElement]);
    this.appendChild(this.viewport);
    this.viewport.addEventListener("wheel", (event) => {
      if (event.ctrlKey || event.metaKey || event.deltaY === 0) {
        return;
      }
      event.preventDefault();
      const rect = this.viewport.getBoundingClientRect();
      this.zoomBy(event.deltaY < 0 ? 1.15 : 1 / 1.15,
        event.clientX - rect.left, event.clientY - rect.top);
    }, { passive: false });
    this.viewport.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0 || this.scale === 1) {
        return;
      }
      this.drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
      this.viewport.setPointerCapture(event.pointerId);
      this.viewport.classList.add("dragging");
    });
    this.viewport.addEventListener("pointermove", (event) => {
      if (this.drag?.pointer !== event.pointerId) {
        return;
      }
      this.offsetX += event.clientX - this.drag.x;
      this.offsetY += event.clientY - this.drag.y;
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      this.updateTransform();
    });
    this.viewport.addEventListener("lostpointercapture", () => {
      this.drag = null;
      this.viewport.classList.remove("dragging");
    });
    new ResizeObserver(() => this.updateTransform()).observe(this.viewport);

    this.zoomLevel = h("span", [new Attribute("class", "zoom-level")], [t("100%")]);
    const zoomButtons = [
      { label: "Zoom out", text: "−", action: () => this.zoomBy(1 / 1.25) },
      { label: "Zoom in", text: "+", action: () => this.zoomBy(1.25) },
      { label: "Reset zoom", text: "Fit", action: () => this.resetZoom() },
    ].map(({label, text, action}) => {
      const button = h("button", [new Attribute("type", "button"),
        new Attribute("aria-label", label), new Attribute("title", label)], [t(text)]);
      button.addEventListener("click", action);
      return button;
    });

    const closeButton = h("button", [new Attribute("type", "button"),
      new Attribute("class", "back-to-reports")], [
      h("span", [new Attribute("aria-hidden", "true")], [t("←")]),
      t("Back to reports"),
    ]);
    closeButton.addEventListener("click", () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "q" }));
    });

    this.pointContainer = h("div", [], []);

    this.ratingButtonGroup = new RatingButtonGroup(viewModel);

    const previousButton = h("button", [new Attribute("class", "button previous")], []);
    previousButton.addEventListener("click", () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    });
    const nextButton = h("button", [new Attribute("class", "button next")], []);
    nextButton.addEventListener("click", () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "d" }));
    });

    this.queueStatus = h("span", [new Attribute("role", "status")], []);
    const queueButtons = [
      { label: "Next unrated", rating: "none" as const },
      { label: "Next to revisit", rating: "uncertain" as const },
    ].map(({label, rating}) => {
      const button = h("button", [new Attribute("type", "button")], [t(label)]);
      button.addEventListener("click", () => this.jumpToRating(rating));
      return button;
    });

    const nav = h(
      "nav",
      [],
      [
        h(
          "ul",
          [],
          [
            h("li", [new Attribute("class", "buttons decision-buttons")], [this.ratingButtonGroup]),
            h("li", [], [closeButton]),
            h("li", [new Attribute("class", "zoom-tools")], [...zoomButtons, this.zoomLevel]),
            h("li", [new Attribute("class", "points")], [this.pointContainer]),
            h("li", [new Attribute("class", "buttons")], [previousButton, nextButton]),
            h("li", [new Attribute("class", "zoom-tools queue-tools")], [...queueButtons, this.queueStatus]),
          ]
        ),
      ]
    );

    this.appendChild(nav);

  }

  private jumpToRating(rating: "none" | "uncertain"): void {
    const { model, navigatorViewModel } = this.viewModel;
    const loc = model.locationProperty.get();
    const leaves = navigatorViewModel.leafNodesByHash[loc.sortKey];
    const current = leaves[loc.hash];
    if (!current) {
      return;
    }

    let next: string | undefined;
    let first: string | undefined;
    for (const [hash, item] of Object.entries(leaves)) {
      if (hash === loc.hash || model.ratingPropertiesByHash.get(hash).get() !== rating) {
        continue;
      }
      if (first === undefined || item.index < leaves[first].index) {
        first = hash;
      }
      if (item.index > current.index && (next === undefined || item.index < leaves[next].index)) {
        next = hash;
      }
    }
    const target = next ?? first;
    if (target === undefined) {
      this.queueStatus.textContent = rating === "none"
        ? "No other unrated reports."
        : "No other reports to revisit.";
      return;
    }
    const destination = loc.clone();
    destination.hash = target;
    model.locationProperty.set(destination);
  }

  private zoomBy(factor: number, x = this.viewport.clientWidth / 2, y = this.viewport.clientHeight / 2): void {
    const next = Math.min(8, Math.max(1, this.scale * factor));
    const ratio = next / this.scale;
    this.offsetX = x - (x - this.offsetX) * ratio;
    this.offsetY = y - (y - this.offsetY) * ratio;
    this.scale = next;
    this.updateTransform();
  }

  private resetZoom(): void {
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.updateTransform();
  }

  private updateTransform(): void {
    this.offsetX = Math.max(this.viewport.clientWidth * (1 - this.scale), Math.min(0, this.offsetX));
    this.offsetY = Math.max(this.viewport.clientHeight * (1 - this.scale), Math.min(0, this.offsetY));
    this.imgElement.style.transform =
      `translate(${this.offsetX}px, ${this.offsetY}px) scale(${this.scale})`;
    this.viewport.classList.toggle("zoomed", this.scale > 1);
    this.zoomLevel.textContent = `${Math.round(this.scale * 100)}%`;
  }

  onLocationChange(loc: Location): void {
    if (loc.viewType === "zoom" && loc.hash in this.imgsByHash && loc.hash !== this.reportHash) {
      this.reportHash = loc.hash;
      this.queueStatus.textContent = "";
      this.imgElement.src = this.imgsByHash[loc.hash].path;
      this.imgElement.alt = "QC report image";
      this.resetZoom();
      this.ratingButtonGroup.onHashChange(loc.hash);
      if (this.pointContainer.hasChildNodes()) {
        this.pointContainer.removeChild(this.pointContainer.firstChild);
      }
      this.pointContainer.appendChild(this.pointsByHash[loc.hash]);
    } else if (loc.viewType !== "zoom") {
      this.reportHash = null;
    }
  }
}
Zoom.define();
