namespace Sahayak.Api.Data;

public enum Step { Idle, Greeting, Identity, Otp, Document, Confirm, Payment, Slip, Done }
public enum SessionStatus { InProgress, PaymentPending, Submitted, Unverified, Cancelled }
public enum DocType { ElectricityBill, VoterId, RationCard, RentAgreement }
public enum PaymentMethod { Upi, Cash, Later }
