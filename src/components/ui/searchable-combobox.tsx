"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PlusIcon, SearchIcon, CloseIcon } from "@/components/icons/inaivo-icons";
import { cn } from "@/lib/utils";

export interface ComboboxOption {
  value: string;
  label: string;
  meta?: string;
}

export function SearchableCombobox({
  label,
  value,
  onChange,
  options,
  placeholder = "Search or select...",
  disabled,
  canAddNew,
  onAddNew,
  addNewLabel = "Add new",
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  disabled?: boolean;
  canAddNew?: boolean;
  onAddNew?: (query: string) => void;
  addNewLabel?: string;
  error?: string;
}) {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.meta && o.meta.toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-xs font-medium text-[#0F172A]">
          {label}
        </label>
        {canAddNew && onAddNew && (
          <button
            type="button"
            onClick={() => onAddNew(query)}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#104477] hover:underline"
          >
            <PlusIcon className="h-3 w-3" />
            <span>{addNewLabel}</span>
          </button>
        )}
      </div>

      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          disabled={disabled}
          value={open ? query : selected ? (selected.meta ? `${selected.label} (${selected.meta})` : selected.label) : ""}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          className={cn(
            "h-9 w-full rounded-md border bg-white pl-2.5 pr-7 text-sm text-[#0F172A] focus:border-[#104477] focus:outline-none disabled:bg-[#F5F7F9] disabled:text-[#5B6778]",
            error ? "border-[#8A2C23]" : "border-[#DDE3EA]"
          )}
        />
        {value && !disabled ? (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => {
              onChange("");
              setQuery("");
            }}
            className="absolute right-2 top-2.5 text-[#5B6778] hover:text-[#0F172A]"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        ) : (
          <SearchIcon className="pointer-events-none absolute right-2 top-2.5 h-3.5 w-3.5 text-[#7E8A9A]" />
        )}
      </div>

      {open && !disabled && (
        <div
          role="listbox"
          className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-[#DDE3EA] bg-white p-1 shadow-md"
        >
          {filtered.length === 0 ? (
            <div className="px-2.5 py-2 text-xs text-[#5B6778]">
              No matches found.
              {canAddNew && onAddNew && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onAddNew(query);
                  }}
                  className="ml-1.5 font-medium text-[#104477] hover:underline"
                >
                  + Add &ldquo;{query || "new"}&rdquo;
                </button>
              )}
            </div>
          ) : (
            filtered.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={opt.value === value}
                onClick={() => {
                  onChange(opt.value);
                  setQuery("");
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs hover:bg-[#F5F7F9]",
                  opt.value === value && "bg-[#EBF2F7] font-semibold text-[#104477]"
                )}
              >
                <span className="truncate">{opt.label}</span>
                {opt.meta && <span className="ml-2 shrink-0 text-[11px] text-[#5B6778]">{opt.meta}</span>}
              </button>
            ))
          )}
        </div>
      )}

      {error && <p className="text-xs text-[#8A2C23]">{error}</p>}
    </div>
  );
}
