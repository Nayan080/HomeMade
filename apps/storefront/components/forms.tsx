"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { z } from "zod";
import { api } from "../lib/api";

export function Newsletter() {
  const [status, setStatus] = useState("");
  const form = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().trim().email("Enter a valid email address.") })) });
  return <form className="newsletter-form" method="post" onSubmit={form.handleSubmit(async data => {
    try { await api("content/newsletter", "POST", data); form.reset(); setStatus("Thanks for joining our table."); }
    catch (error) { setStatus((error as Error).message); }
  })}><label htmlFor="newsletter-email" className="sr-only">Email address</label><div><input id="newsletter-email" type="email" placeholder="Your email address" {...form.register("email")} required/><button className="button" disabled={form.formState.isSubmitting}>Subscribe</button></div><span className="form-feedback" role="status">{form.formState.errors.email?.message || status}</span></form>;
}
export function ContactForm({ subject }: { subject?: string } = {}) {
  const [status, setStatus] = useState("");
  const form = useForm<{ name: string; email: string; subject: string; body: string }>();
  return <form className="form card" method="post" onSubmit={form.handleSubmit(async data => {
    try { await api("content/enquiries", "POST", data); form.reset(); setStatus("Your message has been received."); }
    catch (error) { setStatus((error as Error).message); }
  })}><label>Your name<input {...form.register("name")} required maxLength={150}/></label><label>Email<input type="email" {...form.register("email")} required/></label><label>Subject<input {...form.register("subject")} defaultValue={subject} required maxLength={150}/></label><label>Message<textarea {...form.register("body")} required minLength={10}/></label><button className="button" disabled={form.formState.isSubmitting}>Send message</button><p className="form-feedback" role="status">{status}</p></form>;
}
