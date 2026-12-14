import { toNestErrors, validateFieldsNatively } from '@hookform/resolvers';
import {
  appendErrors,
  type FieldError,
  type FieldErrors,
  type FieldValues,
  type Resolver,
  type ResolverOptions,
} from 'react-hook-form';
import type { TypeOf, ZodType } from 'zod';

/**
 * Zod 4-compatible resolver for react-hook-form.
 *
 * The pinned `@hookform/resolvers@3.9.0` was built for Zod 3: its `zodResolver`
 * reads `error.errors` and does not understand Zod 4's issue shape (e.g.
 * `code: 'invalid_format'` for `.regex()`), so it throws the raw ZodError.
 * In a form submit that surfaces as an "Uncaught (in promise) ZodError" in the
 * console instead of a friendly field message. Bumping the resolver to a
 * Zod-4-aware v5 drags react-hook-form to ^7.55, which breaks the generic
 * `Control`/`Resolver` typing of several unrelated forms — so instead we read
 * Zod 4's `error.issues` here directly.
 *
 * This mirrors the official v5 zod resolver's error mapping, but against the
 * installed (Zod-3-era) `@hookform/resolvers` helpers. Drop-in replacement for
 * `import { zodResolver } from '@hookform/resolvers/zod'`.
 */
export function zodResolver<T extends ZodType<FieldValues>>(
  schema: T,
): Resolver<TypeOf<T>> {
  return async (values, _context, options) => {
    const result = await schema.safeParseAsync(values);
    // The helpers below are FieldValues-invariant; the caller's field type is a
    // subtype, so widening the options here is sound.
    const opts = options as unknown as ResolverOptions<FieldValues>;

    if (result.success) {
      if (options.shouldUseNativeValidation) {
        validateFieldsNatively({}, opts);
      }
      return { values: result.data, errors: {} };
    }

    const validateAllFieldCriteria =
      !options.shouldUseNativeValidation && options.criteriaMode === 'all';

    return {
      values: {},
      errors: toNestErrors(
        parseIssues(result.error.issues, validateAllFieldCriteria),
        opts,
      ) as FieldErrors<TypeOf<T>>,
    };
  };
}

/**
 * Map Zod 4 issues into react-hook-form's flat `{ path: FieldError }` shape.
 * Issues are typed loosely: Zod's issue union is large and version-sensitive,
 * and this walk only touches `code`, `message`, `path`, and (for unions)
 * `errors` — the same fields the official resolver reads.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseIssues(
  issues: any[],
  validateAllFieldCriteria: boolean,
): Record<string, FieldError> {
  const errors: Record<string, FieldError> = {};

  while (issues.length) {
    const issue = issues[0];
    const { code, message, path } = issue;
    const key = (path as PropertyKey[]).join('.');

    if (!errors[key]) {
      if (code === 'invalid_union' && Array.isArray(issue.errors)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const first = (issue.errors as any[]).reduce((a, b) =>
          b.length < a.length ? b : a,
        )[0];
        errors[key] = {
          message: first?.message ?? message,
          type: first?.code ?? code,
        };
      } else {
        errors[key] = { message, type: code };
      }
    }

    if (code === 'invalid_union' && Array.isArray(issue.errors)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (issue.errors as any[]).forEach((nested: any[]) =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        nested.forEach((e: any) =>
          issues.push({ ...e, path: [...path, ...e.path] }),
        ),
      );
    }

    if (validateAllFieldCriteria) {
      const types = errors[key].types;
      const existing = types && types[code];
      errors[key] = appendErrors(
        key,
        validateAllFieldCriteria,
        errors,
        code,
        existing
          ? ([] as string[]).concat(existing as string[], message)
          : message,
      ) as FieldError;
    }

    issues.shift();
  }

  return errors;
}
