import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';

function translateConstraint(
  property: string,
  constraint: string,
  message: string,
): string {
  if (!/\b(?:must|should|an unknown value)\b/i.test(message)) {
    return message;
  }

  switch (constraint) {
    case 'arrayMaxSize': {
      const maximum = message.match(/no more than ([\d.-]+) elements/i)?.[1];
      return maximum
        ? `${property} ne doit pas contenir plus de ${maximum} éléments`
        : `${property} contient trop d’éléments`;
    }
    case 'arrayMinSize': {
      const minimum = message.match(/at least ([\d.-]+) elements/i)?.[1];
      if (!minimum) return `${property} ne contient pas assez d’éléments`;
      const noun = minimum === '1' ? 'élément' : 'éléments';
      return `${property} doit contenir au moins ${minimum} ${noun}`;
    }
    case 'equals':
      return `${property} doit être égal à ${message.split('equal to ').pop()}`;
    case 'isArray':
      return `${property} doit être un tableau`;
    case 'isBoolean':
      return `${property} doit être une valeur booléenne`;
    case 'isDate':
      return `${property} doit être une date valide`;
    case 'isDateString':
    case 'isISO8601':
      return `${property} doit être une date ISO 8601 valide`;
    case 'isEmail':
      return `${property} doit être une adresse e-mail valide`;
    case 'isEnum':
    case 'isIn':
      return `${property} doit avoir une valeur autorisée`;
    case 'isInt':
      return `${property} doit être un nombre entier`;
    case 'isNotEmpty':
      return `${property} ne doit pas être vide`;
    case 'isNumber':
      return `${property} doit être un nombre valide`;
    case 'isObject':
      return `${property} doit être un objet`;
    case 'isString':
      return `${property} doit être une chaîne de caractères`;
    case 'isUrl':
      return `${property} doit être une URL valide`;
    case 'isUUID':
      return `${property} doit être un identifiant UUID valide`;
    case 'length': {
      const limits = message.match(
        /longer than or equal to ([\d.-]+) and shorter than or equal to ([\d.-]+) characters/i,
      );
      const minimum = limits?.[1];
      const maximum = limits?.[2];
      return minimum && maximum
        ? `${property} doit comporter entre ${minimum} et ${maximum} caractères`
        : `${property} a une longueur invalide`;
    }
    case 'matches':
      return `${property} a un format invalide`;
    case 'max': {
      const maximum = message.match(/greater than ([\d.-]+)/i)?.[1];
      return maximum
        ? `${property} ne doit pas dépasser ${maximum}`
        : `${property} dépasse la valeur maximale autorisée`;
    }
    case 'maxLength': {
      const maximum = message.match(/equal to ([\d.-]+) characters/i)?.[1];
      return maximum
        ? `${property} ne doit pas dépasser ${maximum} caractères`
        : `${property} est trop long`;
    }
    case 'min': {
      const minimum = message.match(/less than ([\d.-]+)/i)?.[1];
      return minimum
        ? `${property} doit être supérieur ou égal à ${minimum}`
        : `${property} est inférieur à la valeur minimale autorisée`;
    }
    case 'minLength': {
      const minimum = message.match(/equal to ([\d.-]+) characters/i)?.[1];
      return minimum
        ? `${property} doit comporter au moins ${minimum} caractères`
        : `${property} est trop court`;
    }
    case 'notEquals':
      return `${property} ne doit pas être égal à ${message.split('equal to ').pop()}`;
    case 'nestedValidation':
      return `Chaque valeur de ${property} doit être un objet ou un tableau`;
    case 'whitelistValidation':
      return `${property} n’est pas autorisé`;
    case 'unknownValue':
      return 'La valeur fournie n’est pas valide';
    default:
      return `${property} est invalide`;
  }
}

function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
): string[] {
  const messages: string[] = [];

  for (const error of errors) {
    const property = parentPath
      ? `${parentPath}.${error.property}`
      : error.property;
    for (const [constraint, message] of Object.entries(error.constraints ?? {})) {
      messages.push(translateConstraint(property, constraint, message));
    }
    if (error.children?.length) {
      messages.push(...flattenValidationErrors(error.children, property));
    }
  }

  return messages;
}

export function createValidationException(
  errors: ValidationError[],
): BadRequestException {
  return new BadRequestException(flattenValidationErrors(errors));
}
