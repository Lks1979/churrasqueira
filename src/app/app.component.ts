import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { supabase } from './supabase.service';

type PaymentPercentage = 0 | 50 | 100;

interface Booking {
  id: string;
  date: string;
  name: string;
  phone: string;
  value: number;
  payment: PaymentPercentage;
}

const BOOKINGS_TABLE = 'locacoes_churrasqueira';
const BOOKING_COLUMNS =
  'id, user_id, morador, telefone, data_locacao, valor_total, valor_recebido';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class App implements OnInit, OnDestroy {
  private readonly today = new Date();
  private currentUserId: string | null = null;
  private bookingLoadVersion = 0;
  private authSubscription: ReturnType<typeof supabase.auth.onAuthStateChange>['data']['subscription'] | null =
    null;

  bookings: Booking[] = [];
  isAuthenticated = signal(false);
  authLoading = signal(true);
  sessionReady = signal(false);
  authLoadingMessage = signal('Verificando sua sessão...');
  authError = signal('');
  bookingLoading = signal(false);
  bookingLoadingMessage = signal('');
  email = '';
  password = '';
  year = this.today.getFullYear();
  month = this.today.getMonth();
  editingDate: string | null = null;
  editingId: string | null = null;
  formDate = this.formatDate(this.today.getFullYear(), this.today.getMonth(), this.today.getDate());
  name = '';
  phone = '';
  value = '';
  payment = '0';
  notice = '';
  noticeType: 'error' | 'success' = 'error';

  readonly weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  ngOnInit(): void {
    this.authSubscription = supabase.auth.onAuthStateChange((_event, session) => {
      this.handleAuthSession(session);
    }).data.subscription;

    void this.restoreSession();
  }

  ngOnDestroy(): void {
    this.authSubscription?.unsubscribe();
  }

  async login(event: SubmitEvent): Promise<void> {
    event.preventDefault();

    const email = this.email.trim();
    if (!email || !this.password) {
      this.authError.set('Informe seu e-mail e sua senha.');
      return;
    }

    this.authLoading.set(true);
    this.authLoadingMessage.set('Entrando...');
    this.authError.set('');

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: this.password,
      });

      if (error) {
        this.authError.set(
          error.message === 'Invalid login credentials'
            ? 'E-mail ou senha incorretos.'
            : error.message,
        );
        return;
      }

      if (data.session) {
        this.handleAuthSession(data.session);
      }
    } catch (error: unknown) {
      this.authError.set(this.getErrorMessage(error, 'Não foi possível entrar. Tente novamente.'));
    } finally {
      this.authLoading.set(false);
      this.authLoadingMessage.set('');
    }
  }

  async logout(): Promise<void> {
    this.authLoading.set(true);
    this.authLoadingMessage.set('Saindo...');
    this.authError.set('');

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        throw error;
      }

      this.handleAuthSession(null);
      this.password = '';
    } catch (error: unknown) {
      this.authError.set(this.getErrorMessage(error, 'Não foi possível sair. Tente novamente.'));
    } finally {
      this.authLoading.set(false);
      this.authLoadingMessage.set('');
    }
  }

  get calendarDays(): (number | null)[] {
    const firstWeekday = new Date(this.year, this.month, 1).getDay();
    const daysInMonth = new Date(this.year, this.month + 1, 0).getDate();
    return [
      ...Array<number | null>(firstWeekday).fill(null),
      ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
    ];
  }

  get monthLabel(): string {
    return new Date(this.year, this.month, 1).toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
  }

  get monthlyBookings(): Booking[] {
    const prefix = `${this.year}-${this.pad(this.month + 1)}-`;
    return this.bookings
      .filter((booking) => booking.date.startsWith(prefix))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  get allBookings(): Booking[] {
    return [...this.bookings].sort((a, b) => b.date.localeCompare(a.date));
  }

  get overallReceived(): number {
    return this.bookings.reduce(
      (total, booking) => total + (booking.value * booking.payment) / 100,
      0,
    );
  }

  get overallPending(): number {
    return this.bookings.reduce(
      (total, booking) => total + (booking.value * (100 - booking.payment)) / 100,
      0,
    );
  }

  get receivedTotal(): number {
    return this.monthlyBookings.reduce(
      (total, booking) => total + (booking.value * booking.payment) / 100,
      0,
    );
  }

  get pendingTotal(): number {
    return this.monthlyBookings.reduce(
      (total, booking) => total + (booking.value * (100 - booking.payment)) / 100,
      0,
    );
  }

  get paymentReceived(): number {
    return (Number(this.value) * Number(this.payment)) / 100 || 0;
  }

  get paymentPending(): number {
    return (Number(this.value) * (100 - Number(this.payment))) / 100 || 0;
  }

  formatMoney(amount: number): string {
    return amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  formatDisplayDate(date: string): string {
    return date.split('-').reverse().join('/');
  }

  bookingForDay(day: number): Booking | undefined {
    return this.bookings.find(
      (booking) => booking.date === this.dayDate(day),
    );
  }

  dayDate(day: number): string {
    return this.formatDate(this.year, this.month, day);
  }

  changeMonth(offset: number): void {
    const date = new Date(this.year, this.month + offset, 1);
    this.year = date.getFullYear();
    this.month = date.getMonth();
    this.resetForm();
  }

  selectDate(day: number): void {
    const date = this.formatDate(this.year, this.month, day);
    const booking = this.bookings.find((item) => item.date === date);

    this.formDate = date;
    this.editingDate = booking?.date ?? null;
    this.editingId = booking?.id ?? null;
    this.name = booking?.name ?? '';
    this.phone = booking?.phone ?? '';
    this.value = booking ? String(booking.value) : '';
    this.payment = String(booking?.payment ?? 0);
    this.clearNotice();
  }

  editBooking(booking: Booking): void {
    const [year, month] = booking.date.split('-').map(Number);
    this.year = year;
    this.month = month - 1;
    this.formDate = booking.date;
    this.editingDate = booking.date;
    this.editingId = booking.id;
    this.name = booking.name;
    this.phone = booking.phone;
    this.value = String(booking.value);
    this.payment = String(booking.payment);
    this.clearNotice();
  }

  resetForm(): void {
    this.editingDate = null;
    this.editingId = null;
    this.formDate = this.formatDate(this.year, this.month, 1);
    this.name = '';
    this.phone = '';
    this.value = '';
    this.payment = '0';
    this.clearNotice();
  }

  clearForm(): void {
    this.resetForm();
  }

  async saveBooking(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.bookingLoading()) {
      return;
    }

    const date = this.formDate;
    const name = this.name.trim();
    const phone = this.phone.trim();
    const value = Number(this.value);
    const payment = Number(this.payment);
    const editingId = this.editingId;

    if (!date || !name || !Number.isFinite(value) || value <= 0) {
      this.showNotice('Preencha data, nome e valor válido.');
      return;
    }

    const paymentPercentage: PaymentPercentage | null =
      payment === 0 || payment === 50 || payment === 100 ? payment : null;

    if (paymentPercentage === null) {
      this.showNotice('Selecione uma opção de pagamento válida.');
      return;
    }

    const userId = this.currentUserId;
    if (!userId) {
      this.showNotice('Sua sessão expirou. Entre novamente para salvar a reserva.');
      return;
    }

    if (
      this.bookings.some(
        (booking) => booking.date === date && booking.id !== editingId,
      )
    ) {
      this.showNotice('Este dia já está reservado. Selecione outra data.');
      return;
    }

    this.bookingLoading.set(true);
    this.bookingLoadingMessage.set(
      editingId ? 'Atualizando reserva...' : 'Salvando reserva...',
    );
    this.clearNotice();

    try {
      if ((await this.getAuthenticatedUserId()) !== userId || this.currentUserId !== userId) {
        return;
      }

      const { data: sameDateBookings, error: dateCheckError } = await supabase
        .from(BOOKINGS_TABLE)
        .select('id')
        .eq('user_id', userId)
        .eq('data_locacao', date);

      if (dateCheckError) {
        throw dateCheckError;
      }

      if (sameDateBookings?.some((booking) => booking.id !== editingId)) {
        this.showNotice('Este dia já está reservado. Selecione outra data.');
        return;
      }

      const bookingData = {
        user_id: userId,
        morador: name,
        telefone: phone,
        data_locacao: date,
        valor_total: value,
        valor_recebido: this.receivedAmount(value, paymentPercentage),
      };

      let savedRecord: unknown;
      if (editingId) {
        const { data, error } = await supabase
          .from(BOOKINGS_TABLE)
          .update(bookingData)
          .eq('id', editingId)
          .eq('user_id', userId)
          .select(BOOKING_COLUMNS)
          .maybeSingle();

        if (error) {
          throw error;
        }
        savedRecord = data;
      } else {
        const { data, error } = await supabase
          .from(BOOKINGS_TABLE)
          .insert({ ...bookingData, observacoes: '' })
          .select(BOOKING_COLUMNS)
          .single();

        if (error) {
          throw error;
        }
        savedRecord = data;
      }

      if (this.currentUserId !== userId) {
        return;
      }
      if (!savedRecord) {
        throw new Error('A reserva não foi encontrada ou não pertence à sua conta.');
      }

      const savedBooking = this.mapBooking(savedRecord);
      this.bookings = [
        ...this.bookings.filter((booking) => booking.id !== savedBooking.id),
        savedBooking,
      ];

      const [year, month] = date.split('-').map(Number);
      this.year = year;
      this.month = month - 1;
      this.resetForm();
      this.noticeType = 'success';
      this.notice = editingId
        ? 'Reserva atualizada com sucesso.'
        : 'Reserva salva com sucesso.';
    } catch (error: unknown) {
      this.showNotice(
        this.getBookingErrorMessage(error, 'Não foi possível salvar a reserva no Supabase.'),
      );
    } finally {
      if (this.currentUserId === userId) {
        this.bookingLoading.set(false);
        this.bookingLoadingMessage.set('');
      }
    }
  }

  async deleteBooking(): Promise<void> {
    if (this.bookingLoading()) {
      return;
    }

    const bookingId = this.editingId;
    const userId = this.currentUserId;
    if (!bookingId || !userId || !window.confirm('Excluir esta reserva?')) {
      return;
    }

    this.bookingLoading.set(true);
    this.bookingLoadingMessage.set('Excluindo reserva...');
    this.clearNotice();

    try {
      if ((await this.getAuthenticatedUserId()) !== userId || this.currentUserId !== userId) {
        return;
      }

      const { data, error } = await supabase
        .from(BOOKINGS_TABLE)
        .delete()
        .eq('id', bookingId)
        .eq('user_id', userId)
        .select('id')
        .maybeSingle();

      if (error) {
        throw error;
      }
      if (!data) {
        throw new Error('A reserva não foi encontrada ou não pertence à sua conta.');
      }
      if (this.currentUserId !== userId) {
        return;
      }

      this.bookings = this.bookings.filter((booking) => booking.id !== bookingId);
      this.resetForm();
      this.noticeType = 'success';
      this.notice = 'Reserva excluída com sucesso.';
    } catch (error: unknown) {
      this.showNotice(
        this.getBookingErrorMessage(error, 'Não foi possível excluir a reserva no Supabase.'),
      );
    } finally {
      if (this.currentUserId === userId) {
        this.bookingLoading.set(false);
        this.bookingLoadingMessage.set('');
      }
    }
  }

  statusLabel(booking: Booking): string {
    if (booking.payment === 100) {
      return '100% pago';
    }
    return booking.payment === 50 ? '50% pago' : 'Não pago';
  }

  private async restoreSession(): Promise<void> {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        throw error;
      }

      this.handleAuthSession(data.session);
    } catch (error: unknown) {
      this.authError.set(
        this.getErrorMessage(error, 'Não foi possível verificar sua sessão. Tente novamente.'),
      );
    } finally {
      this.authLoading.set(false);
      this.authLoadingMessage.set('');
      this.sessionReady.set(true);
    }
  }

  private handleAuthSession(session: { user: { id: string } } | null): void {
    if (!session) {
      this.currentUserId = null;
      this.bookingLoadVersion += 1;
      this.isAuthenticated.set(false);
      this.bookings = [];
      this.bookingLoading.set(false);
      this.bookingLoadingMessage.set('');
      this.resetForm();
      return;
    }

    const userId = session.user.id;
    this.isAuthenticated.set(true);
    if (this.currentUserId === userId) {
      return;
    }

    this.currentUserId = userId;
    this.bookingLoadVersion += 1;
    this.bookings = [];
    this.resetForm();
    this.bookingLoading.set(true);
    this.bookingLoadingMessage.set('Carregando reservas...');
    queueMicrotask(() => {
      if (this.currentUserId === userId) {
        void this.loadBookingsForUser(userId);
      }
    });
  }

  private async loadBookingsForUser(userId: string): Promise<void> {
    const requestVersion = ++this.bookingLoadVersion;
    this.bookingLoading.set(true);
    this.bookingLoadingMessage.set('Carregando reservas...');

    try {
      if ((await this.getAuthenticatedUserId()) !== userId || this.currentUserId !== userId) {
        return;
      }

      const records: unknown[] = [];
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase
          .from(BOOKINGS_TABLE)
          .select(BOOKING_COLUMNS)
          .eq('user_id', userId)
          .order('data_locacao', { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) {
          throw error;
        }
        if (requestVersion !== this.bookingLoadVersion || this.currentUserId !== userId) {
          return;
        }

        const page = data ?? [];
        records.push(...page);
        if (page.length < pageSize) {
          break;
        }
      }

      const loadedBookings = records.map((record) => this.mapBooking(record));
      const seenDates = new Set<string>();
      for (const booking of loadedBookings) {
        if (seenDates.has(booking.date)) {
          throw new Error(
            `Há mais de uma reserva para ${this.formatDisplayDate(booking.date)}. Resolva o conflito no Supabase antes de continuar.`,
          );
        }
        seenDates.add(booking.date);
      }

      this.bookings = loadedBookings;
    } catch (error: unknown) {
      if (requestVersion === this.bookingLoadVersion && this.currentUserId === userId) {
        this.bookings = [];
        this.showNotice(
          this.getBookingErrorMessage(error, 'Não foi possível carregar as reservas do Supabase.'),
        );
      }
    } finally {
      if (requestVersion === this.bookingLoadVersion) {
        this.bookingLoading.set(false);
        this.bookingLoadingMessage.set('');
      }
    }
  }

  private async getAuthenticatedUserId(): Promise<string> {
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      throw error;
    }
    if (!data.user) {
      throw new Error('Sua sessão expirou. Entre novamente para continuar.');
    }
    return data.user.id;
  }

  private mapBooking(record: unknown): Booking {
    if (typeof record !== 'object' || record === null) {
      throw new Error('O Supabase retornou uma reserva inválida.');
    }

    const row = record as Record<string, unknown>;
    const id = row['id'];
    const userId = row['user_id'];
    const date = row['data_locacao'];
    const name = row['morador'];
    const phone = row['telefone'];
    const rawValue = row['valor_total'];
    const rawReceived = row['valor_recebido'];

    if (
      typeof id !== 'string' ||
      typeof userId !== 'string' ||
      userId !== this.currentUserId ||
      typeof date !== 'string' ||
      typeof name !== 'string' ||
      (typeof phone !== 'string' && phone !== null) ||
      (typeof rawValue !== 'number' && typeof rawValue !== 'string') ||
      (typeof rawReceived !== 'number' && typeof rawReceived !== 'string')
    ) {
      throw new Error('O Supabase retornou campos inválidos para uma reserva.');
    }

    const value = Number(rawValue);
    const received = Number(rawReceived);
    if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(received)) {
      throw new Error(`A reserva de ${this.formatDisplayDate(date)} possui valores inválidos.`);
    }

    const payment = this.paymentFromReceivedAmount(value, received);
    if (payment === null) {
      throw new Error(
        `A reserva de ${this.formatDisplayDate(date)} tem valor recebido incompatível com 0%, 50% ou 100%. Corrija o registro no Supabase; o valor não foi arredondado.`,
      );
    }

    return {
      id,
      date,
      name,
      phone: phone ?? '',
      value,
      payment,
    };
  }

  private paymentFromReceivedAmount(value: number, received: number): PaymentPercentage | null {
    if (received === 0) {
      return 0;
    }
    if (received === value / 2) {
      return 50;
    }
    if (received === value) {
      return 100;
    }
    return null;
  }

  private receivedAmount(value: number, payment: PaymentPercentage): number {
    switch (payment) {
      case 0:
        return 0;
      case 50:
        return value / 2;
      case 100:
        return value;
    }
  }

  private getBookingErrorMessage(error: unknown, fallback: string): string {
    if (this.isConflictError(error)) {
      return 'Este dia já está reservado. Selecione outra data.';
    }
    return this.getErrorMessage(error, fallback);
  }

  private isConflictError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null || !('code' in error)) {
      return false;
    }
    return error.code === '23505' || error.code === '23P01';
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim()) {
      return error.message;
    }
    if (typeof error === 'object' && error !== null && 'message' in error) {
      const message = error.message;
      if (typeof message === 'string' && message.trim()) {
        return message;
      }
    }
    return fallback;
  }

  private showNotice(message: string): void {
    this.noticeType = 'error';
    this.notice = message;
  }

  private clearNotice(): void {
    this.notice = '';
    this.noticeType = 'error';
  }

  private formatDate(year: number, month: number, day: number): string {
    return `${year}-${this.pad(month + 1)}-${this.pad(day)}`;
  }

  private pad(value: number): string {
    return String(value).padStart(2, '0');
  }
}
