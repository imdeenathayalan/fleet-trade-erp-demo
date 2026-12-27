import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AppMotionProvider } from "@/components/motion/motion-provider";
import { MobileNavToggle } from "@/components/motion/navigation-motions";
import { LabelTabGroup, WormPagination } from "@/components/motion/table-tab-motions";

describe("UI & Motion Components", () => {
  it("renders MobileNavToggle with accessible aria-expanded state", () => {
    const onToggle = vi.fn();
    render(
      <AppMotionProvider>
        <MobileNavToggle open={false} onToggle={onToggle} />
      </AppMotionProvider>
    );
    const btn = screen.getByRole("button", { name: /open navigation menu/i });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("switches active tab in LabelTabGroup", () => {
    const onChange = vi.fn();
    render(
      <AppMotionProvider>
        <LabelTabGroup
          activeId="all"
          onChange={onChange}
          tabs={[
            { id: "all", label: "All Trips" },
            { id: "delivered", label: "Delivered" },
          ]}
        />
      </AppMotionProvider>
    );
    fireEvent.click(screen.getByRole("tab", { name: "Delivered" }));
    expect(onChange).toHaveBeenCalledWith("delivered");
  });

  it("renders WormPagination and navigates pages", () => {
    const onPageChange = vi.fn();
    render(
      <AppMotionProvider>
        <WormPagination page={1} totalPages={3} onPageChange={onPageChange} />
      </AppMotionProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
