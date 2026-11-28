import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import crypto from 'node:crypto';
import { AppError, created, handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import { getDataStore } from '../lib/store.js';
import {
  contactCreateSchema,
  contactsReorderSchema,
  contactUpdateSchema,
} from '../lib/validation.js';
import type { TrustedContact } from '../types.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const userId = requireUserId(event);
    const store = getDataStore();
    const method = event.requestContext.http.method.toUpperCase();
    const rawPath = event.rawPath || event.requestContext.http.path || '';
    const contactId = event.pathParameters?.contactId;

    if (method === 'GET') {
      const contacts = await store.listContacts(userId);
      return ok({ contacts });
    }

    if (method === 'POST') {
      const existing = await store.listContacts(userId);
      if (existing.length >= 10) {
        throw new AppError(400, 'BAD_REQUEST', 'Maximum 10 trusted contacts allowed');
      }
      const parsed = contactCreateSchema.parse(parseJsonBody(event));
      const now = new Date().toISOString();
      const nextPriority = parsed.priority ?? existing.length + 1;

      const contact: TrustedContact = {
        contactId: crypto.randomUUID(),
        userId,
        name: parsed.name,
        phone: parsed.phone,
        relation: parsed.relation,
        priority: nextPriority,
        createdAt: now,
        updatedAt: now,
      };
      await store.saveContact(contact);
      logger.info('Trusted contact created', {
        action: 'contact_create',
        userId,
        contactId: contact.contactId,
      });
      const contacts = await store.listContacts(userId);
      return created({ contact, contacts });
    }

    if (method === 'PUT' && rawPath.endsWith('/contacts/reorder')) {
      const parsed = contactsReorderSchema.parse(parseJsonBody(event));
      const existing = await store.listContacts(userId);
      const byId = new Map(existing.map((c) => [c.contactId, c]));
      const now = new Date().toISOString();

      let rank = 1;
      for (const id of parsed.orderedIds) {
        const contact = byId.get(id);
        if (contact) {
          await store.saveContact({ ...contact, priority: rank++, updatedAt: now });
          byId.delete(id);
        }
      }
      for (const remaining of byId.values()) {
        await store.saveContact({ ...remaining, priority: rank++, updatedAt: now });
      }

      const contacts = await store.listContacts(userId);
      return ok({ contacts });
    }

    if (method === 'PUT' && contactId) {
      const existingList = await store.listContacts(userId);
      const target = existingList.find((c) => c.contactId === contactId);
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Contact not found');
      }
      const parsed = contactUpdateSchema.parse(parseJsonBody(event));
      const updated: TrustedContact = {
        ...target,
        ...parsed,
        updatedAt: new Date().toISOString(),
      };
      await store.saveContact(updated);
      const contacts = await store.listContacts(userId);
      return ok({ contact: updated, contacts });
    }

    if (method === 'DELETE' && contactId) {
      const existingList = await store.listContacts(userId);
      const target = existingList.find((c) => c.contactId === contactId);
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Contact not found');
      }
      await store.deleteContact(userId, contactId);
      const remaining = (await store.listContacts(userId)).map((c, idx) => ({
        ...c,
        priority: idx + 1,
      }));
      for (const c of remaining) {
        await store.saveContact(c);
      }
      logger.info('Trusted contact deleted', {
        action: 'contact_delete',
        userId,
        contactId,
      });
      return ok({ contacts: remaining });
    }

    throw new AppError(400, 'BAD_REQUEST', 'Unsupported contacts operation');
  } catch (error) {
    return handleError(error);
  }
}
