import { NotFoundException, PipeTransform } from '@nestjs/common';
import { z } from 'zod';

// An id that isn't a UUID can't exist, so it is a 404 (docs/api.md), not a database error.
export class UuidPipe implements PipeTransform<string> {
  transform(value: string) {
    if (!z.uuid().safeParse(value).success) throw new NotFoundException();
    return value;
  }
}
