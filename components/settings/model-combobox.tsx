'use client';

import React, { useState, useRef, useEffect, useId, useMemo } from 'react';
import { Check, ChevronDown, Loader2, Search } from 'lucide-react';

interface ModelComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  isLoading?: boolean;
}

export function ModelCombobox({
  value,
  onChange,
  options,
  placeholder,
  isLoading = false,
}: ModelComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  // Deduplica mantendo a ordem original
  const uniqueOptions = useMemo(() => Array.from(new Set(options)), [options]);

  // Só filtra quando o usuário está digitando ativamente;
  // ao abrir clicando no campo ou na seta, mostra TODAS as opções disponíveis.
  const filteredOptions = useMemo(() => {
    if (!isFiltering || !value.trim()) {
      return uniqueOptions;
    }
    const query = value.trim().toLowerCase();
    return uniqueOptions.filter((opt) => opt.toLowerCase().includes(query));
  }, [uniqueOptions, isFiltering, value]);

  // Fecha ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsFiltering(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Mantém o item destacado visível ao navegar com setas
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0 || !listRef.current) return;
    const item = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
    if (item && typeof item.scrollIntoView === 'function') {
      item.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, isOpen]);

  const handleSelect = (option: string) => {
    onChange(option);
    setIsOpen(false);
    setIsFiltering(false);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
    setIsFiltering(true);
    setIsOpen(true);
    setHighlightedIndex(0);
  };

  const handleToggleOpen = () => {
    if (isOpen) {
      setIsOpen(false);
      setIsFiltering(false);
    } else {
      setIsFiltering(false);
      setIsOpen(true);
      const currentIdx = uniqueOptions.indexOf(value);
      setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0 ? -1 : (prev + 1) % filteredOptions.length
        );
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(filteredOptions.length - 1);
      } else {
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0
            ? -1
            : (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
    } else if (e.key === 'Enter' && isOpen) {
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        e.preventDefault();
        handleSelect(filteredOptions[highlightedIndex]);
      } else {
        setIsOpen(false);
        setIsFiltering(false);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setIsFiltering(false);
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={value}
          onChange={handleInputChange}
          onFocus={() => {
            setIsFiltering(false);
            setIsOpen(true);
            const currentIdx = uniqueOptions.indexOf(value);
            setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 pr-11 text-sm font-mono text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all"
        />

        <button
          type="button"
          onClick={handleToggleOpen}
          aria-label={isOpen ? 'Fechar lista de modelos' : 'Abrir lista de modelos'}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          ) : (
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${isOpen ? 'rotate-180 text-blue-600' : ''}`}
            />
          )}
        </button>
      </div>

      {isOpen && (
        <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg ring-1 ring-black/5">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-2 text-[11px] font-medium text-slate-500">
            <span className="flex items-center gap-1.5">
              <Search className="h-3 w-3" />
              {isFiltering && value.trim()
                ? `${filteredOptions.length} de ${uniqueOptions.length} modelos`
                : `${uniqueOptions.length} ${uniqueOptions.length === 1 ? 'modelo disponível' : 'modelos disponíveis'}`}
            </span>
            <span>Digite para filtrar ou usar ID personalizado</span>
          </div>

          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            className="max-h-64 overflow-y-auto py-1"
          >
            {filteredOptions.length > 0 ? (
              filteredOptions.map((option, idx) => {
                const isSelected = option === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <li
                    key={option}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(option);
                    }}
                    className={`flex cursor-pointer items-center justify-between px-3.5 py-2 text-xs font-mono transition-colors ${
                      isSelected
                        ? 'bg-blue-50 font-bold text-blue-700'
                        : isHighlighted
                          ? 'bg-slate-100 text-slate-900'
                          : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{option}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" />}
                  </li>
                );
              })
            ) : (
              <li className="px-3.5 py-3 text-xs text-slate-500">
                Nenhum modelo encontrado para{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">
                  {value}
                </code>
                . Você ainda pode salvar este ID personalizado.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
