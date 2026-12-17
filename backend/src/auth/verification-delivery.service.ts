import { Injectable, ServiceUnavailableException } from '@nestjs/common';

@Injectable()
export class VerificationDeliveryService {
  async sendEmailCode(email: string, code: string): Promise<void> {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!apiKey || !from) {
      throw new ServiceUnavailableException(
        'L’envoi des codes par e-mail n’est pas configuré.',
      );
    }

    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: 'Votre code de vérification Lunetty',
          text: `Votre code de vérification Lunetty est ${code}. Il est valable 10 minutes.`,
        }),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Le service d’envoi des e-mails est momentanément indisponible.',
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Le code de vérification par e-mail n’a pas pu être envoyé.',
      );
    }
  }

  async sendSmsCode(phone: string, code: string): Promise<void> {
    const apiKey = process.env.WINSMS_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'L’envoi des codes par SMS n’est pas configuré.',
      );
    }

    let response: Response;
    try {
      response = await fetch(
        'https://api.winsms.co.za/api/rest/v1/sms/outgoing/send',
        {
          method: 'POST',
          headers: {
            AUTHORIZATION: apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: `Votre code Lunetty est ${code}. Il est valable 10 minutes.`,
            recipients: [{ mobileNumber: phone.replace(/^\+/, '') }],
          }),
        },
      );
    } catch {
      throw new ServiceUnavailableException(
        'Le service d’envoi des SMS est momentanément indisponible.',
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Le code de vérification par SMS n’a pas pu être envoyé.',
      );
    }

    const result: unknown = await response.json();
    if (
      !isRecord(result) ||
      !Array.isArray(result.recipients) ||
      !isRecord(result.recipients[0]) ||
      result.recipients[0].accepted !== true
    ) {
      throw new ServiceUnavailableException(
        'Le service SMS a refusé le numéro de téléphone.',
      );
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
