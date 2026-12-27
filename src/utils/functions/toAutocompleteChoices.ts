/** Discord's limits for the choices of an autocomplete option */
const MAX_CHOICES = 25;
const MAX_CHOICE_LENGTH = 100;

/**
 * The choices for what the user has typed: the values that contain it, ignoring case.
 * Values too long to be sent as a choice are left out.
 */
export function toAutocompleteChoices(values: string[], typed: string): Array<{ name: string; value: string }> {
    const query = typed.toLowerCase();

    return values
        .filter((value) => value.length <= MAX_CHOICE_LENGTH && value.toLowerCase().includes(query))
        .slice(0, MAX_CHOICES)
        .map((value) => ({ name: value, value }));
}
