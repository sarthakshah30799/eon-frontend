import type { FieldErrors, FieldValues } from 'react-hook-form';

export interface FirstFormError {
  path: string;
  message: string;
}

export const getFirstFormError = (
  errors: FieldErrors<FieldValues> | Record<string, unknown> | undefined,
  parentPath = ''
): FirstFormError | null => {
  if (!errors || typeof errors !== 'object') {
    return null;
  }

  const record = errors as Record<string, unknown>;
  if (typeof record.message === 'string' && record.message.trim()) {
    return {
      path: parentPath,
      message: record.message.trim(),
    };
  }

  if (Array.isArray(errors)) {
    for (let index = 0; index < errors.length; index += 1) {
      const nextPath = parentPath ? `${parentPath}.${index}` : String(index);
      const found = getFirstFormError(
        errors[index] as Record<string, unknown>,
        nextPath
      );
      if (found) {
        return found;
      }
    }
    return null;
  }

  for (const [key, value] of Object.entries(record)) {
    if (key === 'ref' || key === 'type' || key === 'types') {
      continue;
    }
    const nextPath = parentPath ? `${parentPath}.${key}` : key;
    const found = getFirstFormError(
      value as Record<string, unknown>,
      nextPath
    );
    if (found) {
      return found;
    }
  }

  return null;
};

const escapeSelectorValue = (value: string): string => {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
};

const isFocusableElement = (element: HTMLElement): boolean => {
  const tag = element.tagName.toLowerCase();
  if (['input', 'select', 'textarea', 'button'].includes(tag)) {
    return !(element as HTMLInputElement).disabled;
  }
  return element.tabIndex >= 0;
};

export const scrollToFirstFormError = (
  errors: FieldErrors<FieldValues> | Record<string, unknown> | undefined,
  container?: HTMLElement | null
): FirstFormError | null => {
  const firstError = getFirstFormError(errors);
  if (!firstError) {
    return null;
  }

  const root: ParentNode = container ?? document;
  const escapedName = escapeSelectorValue(firstError.path);

  const findTarget = (): HTMLElement | null => {
    if (firstError.path) {
      const byName = root.querySelector<HTMLElement>(
        `[name="${escapedName}"]`
      );
      if (byName) return byName;

      const byDataField = root.querySelector<HTMLElement>(
        `[data-field-name="${escapedName}"]`
      );
      if (byDataField) return byDataField;

      const byId = root.querySelector<HTMLElement>(`#${escapedName}`);
      if (byId) return byId;
    }

    const byInvalid = root.querySelector<HTMLElement>(
      '[aria-invalid="true"], [role="alert"], .text-error-600, .text-error, .text-red-500, .text-danger'
    );
    return byInvalid;
  };

  requestAnimationFrame(() => {
    const target = findTarget();
    if (!target) {
      return;
    }

    target.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
      inline: 'nearest',
    });

    if (isFocusableElement(target)) {
      target.focus({ preventScroll: true });
    } else {
      const focusableChild = target.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      focusableChild?.focus({ preventScroll: true });
    }
  });

  return firstError;
};
