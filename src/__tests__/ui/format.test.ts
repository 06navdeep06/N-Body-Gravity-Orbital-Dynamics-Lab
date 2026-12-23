import { formatQuantity, formatSimTime } from "@/lib/utils/format";

describe("formatQuantity", () => {
  it("keeps four figures and drops trailing zeros", () => {
    expect(formatQuantity(1.23456)).toBe("1.235");
    expect(formatQuantity(30)).toBe("30");
    expect(formatQuantity(0)).toBe("0");
  });

  it("writes numbers longer than its precision in full", () => {
    expect(formatQuantity(12345)).toBe("12350");
    expect(formatQuantity(100000, 3)).toBe("100000");
  });

  it("switches to powers of ten at the extremes", () => {
    expect(formatQuantity(3.003e-6)).toBe("3.00×10⁻⁶");
    expect(formatQuantity(-2.5e9)).toBe("-2.50×10⁹");
    expect(formatQuantity(Infinity)).toBe("∞");
  });
});

describe("formatSimTime", () => {
  const years = { label: "yr", earthDaysPerUnit: 365.25 };
  it("picks the unit a person would", () => {
    expect(formatSimTime(1.5, null)).toBe("t = 1.50");
    expect(formatSimTime(0.004, years)).toBe("35.1 h");
    expect(formatSimTime(0.5, years)).toBe("182.6 d");
    expect(formatSimTime(12, years)).toBe("12.0 yr");
  });
});
