import { describe, expect, it } from "vitest";
import {
  analyzeDelivery,
  buildDeliveryContext,
  computePaceWpm,
  countFillers,
  countWords,
  describeDelivery,
  paceLabel,
  sanitizePace,
} from "./delivery";

const asMap = (text: string) =>
  Object.fromEntries(countFillers(text).map((f) => [f.word, f.count]));

describe("countWords", () => {
  it("counts words and keeps contractions together", () => {
    expect(countWords("I don't know, really.")).toBe(4);
    expect(countWords("")).toBe(0);
  });
});

describe("countFillers", () => {
  it("finds hesitations and filler phrases", () => {
    expect(
      asMap(
        "Um, so I, uh, basically led the team. You know, it was kind of hard.",
      ),
    ).toEqual({
      um: 1,
      uh: 1,
      basically: 1,
      "you know": 1,
      "kind of": 1,
    });
  });

  it("counts 'like' as a filler but not in ordinary uses", () => {
    expect(asMap("It was, like, really fast, like, wow")).toEqual({ like: 2 });
    expect(asMap("I like Python and I would like to learn Rust")).toEqual({});
    expect(asMap("It looks like a bug")).toEqual({});
  });

  it("returns nothing for clean text", () => {
    expect(countFillers("I shipped the migration in March.")).toEqual([]);
  });

  it("sorts by frequency", () => {
    const result = countFillers("um um um uh actually");
    expect(result[0]).toEqual({ word: "um", count: 3 });
  });
});

describe("computePaceWpm", () => {
  it("averages across samples long enough to measure", () => {
    // 120 words in 60 s plus 60 words in 30 s = 180 words / 1.5 min.
    expect(
      computePaceWpm([
        { words: 120, ms: 60_000 },
        { words: 60, ms: 30_000 },
      ]),
    ).toBe(120);
  });

  it("ignores short samples and returns null when none qualify", () => {
    expect(computePaceWpm([{ words: 5, ms: 2_000 }])).toBeNull();
    expect(computePaceWpm([])).toBeNull();
  });
});

describe("sanitizePace", () => {
  it("accepts believable numbers only", () => {
    expect(sanitizePace(139.6)).toBe(140);
    expect(sanitizePace(5)).toBeNull();
    expect(sanitizePace(9000)).toBeNull();
    expect(sanitizePace("fast")).toBeNull();
    expect(sanitizePace(NaN)).toBeNull();
  });
});

describe("paceLabel", () => {
  it("labels slow, steady and fast speech", () => {
    expect(paceLabel(90)).toBe("slow");
    expect(paceLabel(140)).toBe("steady");
    expect(paceLabel(190)).toBe("fast");
  });
});

describe("analyzeDelivery", () => {
  it("summarises length and fillers across answers", () => {
    const stats = analyzeDelivery(
      ["Um I led the migration", "We shipped it, you know, on time", ""],
      130,
    );

    expect(stats).toMatchObject({
      answers: 2,
      totalWords: 12,
      avgWords: 6,
      longestWords: 7,
      fillerTotal: 2,
      paceWpm: 130,
    });
    expect(stats?.topFillers.map((f) => f.word).sort()).toEqual([
      "um",
      "you know",
    ]);
  });

  it("returns null when there are no answers", () => {
    expect(analyzeDelivery([])).toBeNull();
    expect(analyzeDelivery(["   "])).toBeNull();
  });
});

describe("describeDelivery", () => {
  it("writes a readable summary for the coach", () => {
    const text = describeDelivery(
      analyzeDelivery(["um we shipped it basically on time today"], 150)!,
    );
    expect(text).toContain("Answers: 1");
    expect(text).toContain('"um" x1');
    expect(text).toContain("150 words per minute (steady)");
  });

  it("explains when pace was not measured", () => {
    const text = describeDelivery(analyzeDelivery(["clean answer here"])!);
    expect(text).toContain("no filler words detected");
    expect(text).toContain("pace not measured");
  });
});

describe("buildDeliveryContext", () => {
  it("is empty when there is nothing to measure", () => {
    expect(buildDeliveryContext([], null)).toBe("");
  });

  it("includes the metrics and an instruction not to invent any", () => {
    const text = buildDeliveryContext(["um we shipped the thing today"], 140);
    expect(text).toContain("Answers: 1");
    expect(text).toContain("140 words per minute");
    expect(text).toContain("Never invent metrics");
  });
});
