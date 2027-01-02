import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Check, X } from 'lucide-react';
import { computeDropdownPosition } from '../../utils/dropdownPosition.js';

export default function SearchableSelect({
  id,
  name,
  value = '',
  onChange,
  options = [],
  placeholder = 'Select an option...',
  disabledPlaceholder = 'Select state first',
  searchPlaceholder = 'Search...',
  noResultsText = 'No matching options found',
  disabled = false,
  className = '',
  maxRenderedOptions = 150,
  minMenuWidth = null,
  allowCustom = false,
  onSearchChange,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuPosition, setMenuPosition] = useState(null);

  const containerRef = useRef(null);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);
  const listRef = useRef(null);

  // Normalize options to { label, value }
  const normalizedOptions = options.map((opt) =>
    typeof opt === 'object' && opt !== null ? opt : { label: String(opt), value: String(opt) }
  );

  // Filter options based on search query across label and optional searchText metadata
  const trimmedQuery = searchQuery.trim();
  const q = trimmedQuery.toLowerCase();
  const filteredOptions = q
    ? normalizedOptions.filter((opt) => {
        const label = (opt.label || '').toLowerCase();
        const extra = (opt.searchText || '').toLowerCase();
        return label.includes(q) || extra.includes(q);
      })
    : normalizedOptions;

  const hasExactCustomMatch = Boolean(
    allowCustom &&
      trimmedQuery &&
      normalizedOptions.some(
        (opt) => opt.label.toLowerCase() === q || String(opt.value || '').toLowerCase() === q
      )
  );

  const renderedOptions =
    maxRenderedOptions && filteredOptions.length > maxRenderedOptions
      ? filteredOptions.slice(0, maxRenderedOptions)
      : filteredOptions;

  // Find currently selected option
  const selectedOption = normalizedOptions.find(
    (opt) =>
      String(opt.value) === String(value) ||
      (opt.value && value && String(opt.value).toLowerCase() === String(value).toLowerCase()) ||
      (opt.label && value && String(opt.label).toLowerCase() === String(value).toLowerCase())
  );

  const updatePosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      setIsOpen(false);
      return;
    }
    const pos = computeDropdownPosition(
      rect,
      { width: window.innerWidth, height: window.innerHeight },
      { minMenuWidth: parseInt(minMenuWidth, 10) || 0 }
    );
    setMenuPosition(pos);
  }, [minMenuWidth]);

  // Close on outside click (checking both trigger container and portaled menu)
  useEffect(() => {
    const handleOutsideClick = (e) => {
      const insideTrigger = containerRef.current && containerRef.current.contains(e.target);
      const insideMenu = menuRef.current && menuRef.current.contains(e.target);
      if (!insideTrigger && !insideMenu) {
        setIsOpen(false);
        setSearchQuery('');
        setHighlightedIndex(-1);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  // Compute position, focus search input safely, and track parent scroll/resize while open
  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setHighlightedIndex(-1);
      setMenuPosition(null);
      return undefined;
    }

    setHighlightedIndex(-1);
    updatePosition();

    const focusTimer = requestAnimationFrame(() => {
      if (searchInputRef.current) {
        searchInputRef.current.focus({ preventScroll: true });
      }
    });

    const handleScroll = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen, updatePosition]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (highlightedIndex >= 0 && listRef.current) {
      const items = listRef.current.querySelectorAll('.searchable-select-item');
      if (items[highlightedIndex]) {
        items[highlightedIndex].scrollIntoView({ block: 'nearest' });
      }
    }
  }, [highlightedIndex]);

  const handleToggle = () => {
    if (disabled) return;
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (val) => {
    setIsOpen(false);
    setSearchQuery('');
    setHighlightedIndex(-1);
    if (onChange) {
      try {
        onChange(val);
      } catch (err) {
        console.error('Error in SearchableSelect onChange:', err);
      }
    }
  };

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (renderedOptions.length === 0) return;
      setHighlightedIndex((prev) =>
        prev < renderedOptions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (renderedOptions.length === 0) return;
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : renderedOptions.length - 1
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < renderedOptions.length) {
        handleSelect(renderedOptions[highlightedIndex].value);
      } else if (filteredOptions.length === 1) {
        handleSelect(filteredOptions[0].value);
      } else if (allowCustom && trimmedQuery && !hasExactCustomMatch) {
        handleSelect(trimmedQuery);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setSearchQuery('');
    }
  };

  return (
    <div
      ref={containerRef}
      id={id ? `${id}-container` : undefined}
      style={{ position: 'relative', width: '100%' }}
      onKeyDown={handleKeyDown}
    >
      {/* Trigger Button */}
      <button
        type="button"
        id={id}
        name={name}
        disabled={disabled}
        onClick={handleToggle}
        className={`form-input ${className}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          cursor: disabled ? 'not-allowed' : 'pointer',
          backgroundColor: disabled ? '#f8fafc' : '#ffffff',
          color: disabled ? '#94a3b8' : selectedOption ? '#1e293b' : '#94a3b8',
          borderColor: isOpen ? '#2563eb' : undefined,
          boxShadow: isOpen ? '0 0 0 3px rgba(37, 99, 235, 0.12)' : undefined,
          userSelect: 'none',
          textAlign: 'left',
          height: '40px',
          padding: '0.55rem 0.75rem',
        }}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        data-empty={!selectedOption}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: '0.875rem',
            fontWeight: selectedOption ? 500 : 400,
          }}
        >
          {disabled
            ? disabledPlaceholder
            : selectedOption
            ? selectedOption.label
            : placeholder}
        </span>
        <ChevronDown
          size={15}
          style={{
            flexShrink: 0,
            color: disabled ? '#cbd5e1' : '#64748b',
            transform: isOpen ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s ease',
          }}
        />
      </button>

      {/* Portaled Dropdown Menu (escapes modal/table overflow clipping) */}
      {isOpen && !disabled && menuPosition && createPortal(
        <div
          ref={menuRef}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleKeyDown}
          style={{
            position: 'fixed',
            ...(menuPosition.openUpward
              ? { bottom: `${menuPosition.bottom}px` }
              : { top: `${menuPosition.top}px` }),
            left: `${menuPosition.left}px`,
            width: `${menuPosition.width}px`,
            backgroundColor: '#ffffff',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            boxShadow:
              '0 12px 28px -4px rgba(15, 23, 42, 0.16), 0 8px 12px -6px rgba(15, 23, 42, 0.08)',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Search Box Header */}
          <div
            style={{
              padding: '0.45rem 0.55rem',
              borderBottom: '1px solid #f1f5f9',
              backgroundColor: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <Search size={14} style={{ color: '#94a3b8', flexShrink: 0 }} />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setHighlightedIndex(-1);
                onSearchChange?.(e.target.value);
              }}
              placeholder={searchPlaceholder}
              style={{
                width: '100%',
                border: 'none',
                background: 'transparent',
                outline: 'none',
                fontSize: '0.8125rem',
                color: '#1e293b',
                padding: '2px 0',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 2,
                  cursor: 'pointer',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Options List */}
          <div
            ref={listRef}
            role="listbox"
            style={{
              maxHeight: `${menuPosition.listMaxHeight}px`,
              overflowY: 'auto',
              padding: '0.25rem 0',
            }}
          >
            {allowCustom && trimmedQuery && !hasExactCustomMatch && (
              <div
                className="searchable-select-item"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(trimmedQuery);
                }}
                style={{
                  padding: '0.45rem 0.65rem',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  color: '#1d4ed8',
                  backgroundColor: '#eff6ff',
                  borderBottom: renderedOptions.length > 0 ? '1px solid #dbeafe' : 'none',
                  fontWeight: 600,
                }}
              >
                Use &ldquo;{trimmedQuery}&rdquo;
              </div>
            )}
            {renderedOptions.length === 0 ? (
              !(allowCustom && trimmedQuery && !hasExactCustomMatch) && (
                <div
                  style={{
                    padding: '0.75rem',
                    textAlign: 'center',
                    color: '#94a3b8',
                    fontSize: '0.8rem',
                  }}
                >
                  {noResultsText}
                </div>
              )
            ) : (
              <>
                {renderedOptions.map((opt, idx) => {
                  const isSelected =
                    selectedOption &&
                    (String(selectedOption.value) === String(opt.value) ||
                      (selectedOption.value &&
                        opt.value &&
                        String(selectedOption.value).toLowerCase() === String(opt.value).toLowerCase()));
                  const isHighlighted = idx === highlightedIndex;
                  const indentRem = opt.depth ? Math.min(opt.depth * 0.65, 2.0) : 0;

                  return (
                    <div
                      key={`${opt.value}-${idx}`}
                      className="searchable-select-item"
                      role="option"
                      aria-selected={isSelected}
                      title={opt.breadcrumb || opt.label}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(opt.value);
                      }}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      style={{
                        padding: '0.45rem 0.65rem',
                        paddingLeft: `${0.65 + indentRem}rem`,
                        fontSize: '0.825rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        cursor: 'pointer',
                        backgroundColor: isSelected
                          ? '#eff6ff'
                          : isHighlighted
                          ? '#f1f5f9'
                          : 'transparent',
                        color: isSelected
                          ? '#1d4ed8'
                          : opt.eligibleCount === 0
                          ? '#64748b'
                          : '#334155',
                        fontWeight: isSelected ? 600 : opt.depth === 0 ? 500 : 400,
                      }}
                    >
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {opt.label}
                      </span>
                      {isSelected && (
                        <Check
                          size={14}
                          style={{ color: '#2563eb', flexShrink: 0 }}
                        />
                      )}
                    </div>
                  );
                })}
                {filteredOptions.length > renderedOptions.length && (
                  <div
                    style={{
                      padding: '0.45rem 0.65rem',
                      fontSize: '0.73rem',
                      color: '#64748b',
                      backgroundColor: '#f8fafc',
                      borderTop: '1px solid #f1f5f9',
                      textAlign: 'center',
                    }}
                  >
                    Showing {renderedOptions.length} of {filteredOptions.length} matches — type to filter further
                  </div>
                )}
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
