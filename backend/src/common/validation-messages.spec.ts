import { ValidationError } from 'class-validator';
import { createValidationException } from './validation-messages';

describe('createValidationException', () => {
  it('returns French validation messages and keeps nested field paths and limits', () => {
    const childError = new ValidationError();
    childError.property = 'name';
    childError.constraints = {
      minLength: 'name must be longer than or equal to 3 characters',
    };

    const error = new ValidationError();
    error.property = 'profile';
    error.children = [childError];

    const exception = createValidationException([error]);

    expect(exception.getStatus()).toBe(400);
    expect(exception.getResponse()).toMatchObject({
      message: ['profile.name doit comporter au moins 3 caractères'],
    });
  });

  it('translates format validation failures', () => {
    const error = new ValidationError();
    error.property = 'slug';
    error.constraints = {
      matches: 'slug must match the specified pattern',
    };

    expect(createValidationException([error]).getResponse()).toMatchObject({
      message: ['slug a un format invalide'],
    });
  });

  it('translates unknown properties and unknown values', () => {
    const unknownProperty = new ValidationError();
    unknownProperty.property = 'unexpectedField';
    unknownProperty.constraints = {
      whitelistValidation: 'property unexpectedField should not exist',
    };

    const unknownValue = new ValidationError();
    unknownValue.property = 'payload';
    unknownValue.constraints = {
      unknownValue: 'an unknown value was passed to the validate function',
    };

    expect(
      createValidationException([unknownProperty, unknownValue]).getResponse(),
    ).toMatchObject({
      message: [
        'unexpectedField n’est pas autorisé',
        'La valeur fournie n’est pas valide',
      ],
    });
  });

  it('preserves custom French validation messages', () => {
    const error = new ValidationError();
    error.property = 'price';
    error.constraints = {
      min: 'Le prix doit être supérieur à zéro.',
    };

    expect(createValidationException([error]).getResponse()).toMatchObject({
      message: ['Le prix doit être supérieur à zéro.'],
    });
  });
});
